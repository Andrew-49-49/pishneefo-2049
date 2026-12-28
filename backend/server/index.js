import express from 'express';
import cookieParser from 'cookie-parser';
import { router } from './routes.js';
import { prisma, Prisma, pruneSessions, seedIfEmpty } from './db.js';

const PORT = Number(process.env.PORT) || 4000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();

// อยู่หลัง reverse proxy (nginx / Cloud Run) — ต้องเชื่อ X-Forwarded-For เพื่อให้ req.ip ถูกต้อง
// ไม่งั้นตัวจำกัดจำนวนครั้งล็อกอินจะเห็นทุกคนเป็น IP เดียวกัน
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
app.disable('x-powered-by');

app.use('/api/import', express.json({ limit: '10mb' }));   // เฉพาะไฟล์สำรองที่ต้องล็อกอินก่อน
app.use(express.json({ limit: '100kb' }));                 // endpoint สาธารณะ: จำกัดขนาดให้เล็ก
app.use(cookieParser());

// ส่วนหัวความปลอดภัยพื้นฐาน (ไม่ต้องพึ่ง helmet)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');

  // CSRF (defence in depth on top of SameSite=Strict): a state-changing request that carries an Origin header
  // must come from this host, a dev localhost, or an origin listed in ALLOWED_ORIGINS.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
    let ok = false;
    try {
      const o = new URL(req.headers.origin);
      const host = (req.headers['x-forwarded-host'] ?? req.headers.host ?? '').toString().split(',')[0].trim();
      const allowed = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      ok = o.host === host || allowed.includes(o.origin)
        || (!isProd && ['localhost', '127.0.0.1', '[::1]'].includes(o.hostname));
    } catch { ok = false; }
    if (!ok) return res.status(403).json({ error: 'Origin ไม่ได้รับอนุญาต' });
  }
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/api/health', async (_req, res) => {
  const database = await prisma.$queryRaw`SELECT 1`.then(() => 'up', () => 'down');
  res.status(database === 'up' ? 200 : 503).json({ ok: database === 'up', database, uptime: Math.round(process.uptime()) });
});
app.use('/api', router);

// 404 ของ API ต้องเป็น JSON ไม่ใช่ HTML ของ SPA
app.use('/api', (_req, res) => res.status(404).json({ error: 'ไม่พบ endpoint นี้' }));

// ตัวจับ error กลางทาง — ตอบ JSON เสมอ ไม่ปล่อย stack trace หรือรายละเอียดฐานข้อมูลออกไป
app.use((err, _req, res, _next) => {
  const unavailable = err instanceof Prisma.PrismaClientInitializationError || ['P1001', 'P1002', 'P1017', 'P2024', 'P2028'].includes(err.code);
  const conflict = err.code === 'P2002' || err.code === 'P2034';
  const status = err.status ?? (unavailable ? 503 : conflict ? 409 : 500);
  // database error messages can quote whole rows, so production logs keep only the code
  if (status >= 500) console.error('[server]', isProd ? `${err.name} ${err.code ?? ''}` : err);
  const message = err.status && err.status < 500 ? err.message
    : unavailable ? 'ฐานข้อมูลไม่พร้อมใช้งาน กรุณาลองใหม่'
    : conflict ? 'ข้อมูลชนกัน กรุณาลองใหม่'
    : 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';
  res.status(status).json({ error: message });
});

// The schema comes from `npm run db:deploy`; refuse to start rather than serve errors.
try {
  await prisma.category.count();
} catch (err) {
  console.error(`Cannot use the database (${err.code ?? err.errorCode ?? err.name}). Check DATABASE_URL and run "npm run db:deploy".`);
  process.exit(1);
}
// Starter data is opt-in so an empty database is never filled behind your back before a migration.
const seeded = process.env.SEED_ON_EMPTY === '1' && await seedIfEmpty();
await pruneSessions();
setInterval(() => pruneSessions().catch((err) => console.error('[sessions]', err.message)), 6 * 3600_000).unref();   // เก็บกวาดเซสชันหมดอายุทุก 6 ชั่วโมง

const server = app.listen(PORT, () => {
  console.log(`\n  Pishneefo 2049 API`);
  console.log(`  ➜  http://localhost:${PORT}/api/health`);
  if (seeded) console.log('  ➜  สร้างฐานข้อมูลใหม่พร้อมข้อมูลตั้งต้นแล้ว');
  console.log('  ➜  API-only server\n');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => prisma.$disconnect().then(() => process.exit(0)));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
