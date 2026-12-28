import crypto from 'node:crypto';
import { prisma } from './db.js';

/**
 * การตรวจสอบสิทธิ์ฝั่งเซิร์ฟเวอร์
 *
 * ต่างจากเวอร์ชัน localStorage ตรงที่ตอนนี้ "ของจริง" แล้ว:
 *  · รหัสผ่าน hash ด้วย scrypt (มาตรฐาน memory-hard ใน node:crypto ไม่ต้องลง lib)
 *  · session token สุ่ม 32 ไบต์ ส่งกลับเป็น httpOnly cookie — JavaScript ในหน้าเว็บอ่านไม่ได้
 *    ต่อให้มีช่อง XSS ก็ขโมย token ไปใช้ต่อไม่ได้
 *  · ในฐานข้อมูลเก็บแค่ sha256 ของ token ถ้าไฟล์ DB หลุด ก็ยังปลอมเซสชันไม่ได้
 *  · ทุก route ที่แก้ข้อมูลถูกบังคับผ่าน requireAuth — client แก้อะไรก็ข้ามไม่ได้
 *  · จำกัดจำนวนครั้งที่ล็อกอินผิดต่อ IP
 */

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 7;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 10;

export const SESSION_COOKIE = 'p2049_session';

const hex = (buf) => buf.toString('hex');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTS, (err, key) => (err ? reject(err) : resolve(hex(key))));
  });
}

/** เทียบแบบใช้เวลาคงที่ กัน timing attack */
function safeEqual(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function checkPasswordStrength(password) {
  const problems = [];
  if (typeof password !== 'string' || password.length < 8) problems.push('ต้องยาวอย่างน้อย 8 ตัวอักษร');
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) problems.push('ต้องมีทั้งตัวพิมพ์เล็กและพิมพ์ใหญ่');
  if (!/[0-9]/.test(password)) problems.push('ต้องมีตัวเลขอย่างน้อย 1 ตัว');
  const weak = ['password', '12345678', 'qwertyui', 'admin123', 'pishneefo'];
  if (weak.some((w) => String(password).toLowerCase().includes(w))) problems.push('เดาง่ายเกินไป');
  return { ok: problems.length === 0, problems };
}

export async function hasAccount() {
  return (await prisma.user.count()) > 0;
}

export async function createAccount(username, password) {
  if (await hasAccount()) return { ok: false, error: 'มีบัญชีผู้ดูแลอยู่แล้ว' };
  const name = String(username ?? '').replace(/\0/g, '').trim();
  if (name.length < 3) return { ok: false, error: 'ชื่อผู้ใช้ต้องยาวอย่างน้อย 3 ตัวอักษร' };

  const strength = checkPasswordStrength(password);
  if (!strength.ok) return { ok: false, error: strength.problems.join(' · ') };

  const salt = hex(crypto.randomBytes(16));
  const passwordHash = await scrypt(password, salt);
  const id = crypto.randomUUID();

  // ล็อกระดับฐานข้อมูล: สองคำขอ setup พร้อมกันต้องได้ผู้ดูแลคนเดียว
  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2049, 2)`;
    if (await tx.user.count() > 0) return false;
    await tx.user.create({ data: { id, username: name, passwordHash, salt } });
    return true;
  });
  if (!created) return { ok: false, error: 'มีบัญชีผู้ดูแลอยู่แล้ว' };

  return { ok: true, user: { id, username: name } };
}

/* ───────────── จำกัดจำนวนครั้งที่ล็อกอินผิด ───────────── */

export async function lockStatus(ip) {
  const row = await prisma.loginAttempt.findUnique({ where: { ip } });
  if (!row?.lockedUntil) return { locked: false, minutesLeft: 0 };
  const left = row.lockedUntil.getTime() - Date.now();
  if (left <= 0) {
    await prisma.loginAttempt.update({ where: { ip }, data: { failures: 0, lockedUntil: null } });
    return { locked: false, minutesLeft: 0 };
  }
  return { locked: true, minutesLeft: Math.ceil(left / 60000) };
}

/** นับครั้งแบบ atomic ก่อนตรวจรหัส เพื่อไม่ให้ยิงพร้อมกันหลายคำขอแล้วหลุดเพดาน */
async function countAttempt(ip) {
  const [row] = await prisma.$queryRaw`
    INSERT INTO login_attempts (ip, failures) VALUES (${ip}, 1)
    ON CONFLICT (ip) DO UPDATE SET failures = login_attempts.failures + 1
    RETURNING failures`;
  return row.failures;
}

const lock = (ip) => prisma.loginAttempt.update({
  where: { ip }, data: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) },
});

const clearFailures = (ip) => prisma.loginAttempt.deleteMany({ where: { ip } });

/* ───────────── login / session ───────────── */

export async function login(username, password, ip, userAgent) {
  const status = await lockStatus(ip);
  if (status.locked) return { ok: false, status: 429, error: `ใส่รหัสผิดหลายครั้งเกินไป กรุณารออีก ${status.minutesLeft} นาที` };

  const attempt = await countAttempt(ip);
  if (attempt > MAX_FAILURES) {
    await lock(ip);
    return { ok: false, status: 429, error: `ใส่รหัสผิดหลายครั้งเกินไป กรุณารออีก ${LOCK_MINUTES} นาที` };
  }

  const user = await prisma.user.findUnique({ where: { username: String(username ?? '').replace(/\0/g, '').trim() } });

  // ถึงไม่เจอ user ก็ยังคำนวณ scrypt ให้เสียเวลาเท่ากัน จะได้ไม่รู้ว่าชื่อผู้ใช้มีจริงหรือไม่
  const salt = user?.salt ?? hex(crypto.randomBytes(16));
  const candidate = await scrypt(String(password ?? ''), salt);
  const matches = user ? safeEqual(candidate, user.passwordHash) : false;

  if (!matches) {
    const shouldLock = attempt >= MAX_FAILURES;
    if (shouldLock) await lock(ip);
    return {
      ok: false,
      status: 401,
      error: shouldLock
        ? `ใส่รหัสผิด ${MAX_FAILURES} ครั้งติด ระบบล็อกไว้ ${LOCK_MINUTES} นาที`
        : `ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง (เหลืออีก ${MAX_FAILURES - attempt} ครั้ง)`,
    };
  }

  await clearFailures(ip);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { ok: true, user: { id: user.id, username: user.username }, token: await createSession(user.id, userAgent) };
}

export async function createSession(userId, userAgent) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await prisma.session.create({
    data: { tokenHash: sha256(token), userId, expiresAt, userAgent: String(userAgent ?? '').slice(0, 200) },
  });
  return { token, expiresAt: expiresAt.toISOString() };
}

export async function resolveSession(token) {
  if (!token) return null;
  const tokenHash = sha256(token);
  const row = await prisma.session.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.session.deleteMany({ where: { tokenHash } });
    return null;
  }
  return { id: row.user.id, username: row.user.username, lastLoginAt: row.user.lastLoginAt?.toISOString() ?? null };
}

export async function destroySession(token) {
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

export async function changePassword(userId, current, next) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, error: 'ไม่พบบัญชีผู้ใช้' };

  const candidate = await scrypt(String(current ?? ''), user.salt);
  if (!safeEqual(candidate, user.passwordHash)) return { ok: false, error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' };

  const strength = checkPasswordStrength(next);
  if (!strength.ok) return { ok: false, error: strength.problems.join(' · ') };

  const salt = hex(crypto.randomBytes(16));
  const passwordHash = await scrypt(next, salt);

  // เปลี่ยนรหัสแล้วต้องเตะทุกเซสชันออก แล้วออกใหม่ให้เฉพาะเครื่องนี้
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash, salt } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);

  return { ok: true };
}

/* ───────────── middleware ───────────── */

export async function requireAuth(req, res, next) {
  const user = await resolveSession(req.cookies?.[SESSION_COOKIE]);
  if (!user) {
    res.status(401).json({ error: 'ต้องเข้าสู่ระบบก่อน' });
    return;
  }
  req.user = user;
  next();
}

export function cookieOptions(expiresAt) {
  return {
    httpOnly: true,                                   // JS ในหน้าเว็บอ่านไม่ได้
    sameSite: 'strict',                               // กัน CSRF ข้ามเว็บ
    secure: process.env.NODE_ENV === 'production',    // บังคับ HTTPS ตอนขึ้นจริง
    path: '/',
    expires: expiresAt ? new Date(expiresAt) : undefined,
  };
}
