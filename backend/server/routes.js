import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  prisma, Prisma, backendRoot, COD, PRODUCT_INCLUDE, ORDER_INCLUDE, toProduct, toOrder, toArticle, toFaq,
  legacyStatus, getDocument, setDocument, getSettings, saveSettings, categoryIds, insertProduct, insertOrder,
  productLookup, upsertCustomer, syncOrderSequence, seed,
} from './db.js';
import {
  SESSION_COOKIE, changePassword, cookieOptions, createAccount, createSession, destroySession,
  hasAccount, login, requireAuth, resolveSession,
} from './auth.js';
import { seedOrders } from './seed-data.js';

export const router = express.Router();

/* ─────────────────────────── ตัวช่วย validate ───────────────────────────
   กฎเหล็ก: อย่าเชื่อข้อมูลจาก client ต่อให้ฝั่งหน้าเว็บจะตรวจมาแล้วก็ตาม
   ─────────────────────────────────────────────────────────────────────── */

// PostgreSQL text cannot hold NUL bytes
const str = (v, max = 2000) => String(v ?? '').replace(/\0/g, '').slice(0, max);
const MAX_AMOUNT = 1_000_000_000;
const MAX_STOCK = 1_000_000;
/** VND amounts are whole numbers. */
const money = (v, max = MAX_AMOUNT) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};
const bool = (v) => !!v;
const MATERIALS = ['Gold', 'Silver', 'Mixed Metal'];
const STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];
const TRANSITIONS = {
  pending: ['paid', 'shipped', 'completed', 'cancelled'],
  paid: ['pending', 'shipped', 'completed', 'cancelled'],
  shipped: ['paid', 'completed', 'cancelled'],
  completed: ['cancelled'],
  cancelled: [],
};
const FULFILLMENT_TRANSITIONS = {
  pending: ['assembling', 'shipped', 'completed', 'cancelled'],
  assembling: ['pending', 'shipped', 'completed', 'cancelled'],
  shipped: ['assembling', 'completed', 'cancelled'],
  completed: ['cancelled'],
  cancelled: [],
};
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function validateProduct(body) {
  const errors = [];
  const name = str(body.name, 200).trim();
  if (!name) errors.push('ต้องใส่ชื่อสินค้า');

  const price = money(body.price);
  if (price === null || price <= 0) errors.push('ราคาต้องเป็นตัวเลขมากกว่า 0');

  const originalPrice = body.originalPrice === undefined || body.originalPrice === null || body.originalPrice === ''
    ? null
    : money(body.originalPrice);
  if (body.originalPrice && originalPrice === null) errors.push('ราคาเดิมไม่ถูกต้อง');
  if (originalPrice !== null && price !== null && originalPrice <= price) errors.push('ราคาเดิมต้องสูงกว่าราคาขาย');

  const stock = money(body.stock ?? 0, MAX_STOCK);
  if (stock === null) errors.push('สต็อกต้องเป็นจำนวนเต็มไม่ติดลบ');

  const category = await prisma.category.findFirst({ where: { name: str(body.category, 80), active: true } });
  if (!category) errors.push('หมวดหมู่ไม่ถูกต้อง');

  const material = MATERIALS.includes(body.material) ? body.material : null;
  if (!material) errors.push('วัสดุไม่ถูกต้อง');

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      data: {
        name,
        price: String(price),
        originalPrice: originalPrice ? String(originalPrice) : null,
        stock,
        categoryId: category.id,
        material,
        image: str(body.image, 1000).trim(),
        shortDescription: str(body.shortDescription, 500),
        description: str(body.description, 5000),
        sku: str(body.sku, 60).trim() || null,
        badge: str(body.badge, 60).trim() || null,
        isFeatured: bool(body.isFeatured),
        active: body.active === undefined ? true : bool(body.active),
      },
      slug: str(body.slug, 200).trim() || slugify(name),
      gallery: Array.isArray(body.gallery) ? body.gallery.map((g) => str(g, 1000).trim()).filter(Boolean).slice(0, 12) : [],
    },
  };
}

function slugify(text) {
  return String(text).toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-')
    .replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** ทำให้ slug ไม่ชนกัน (คอลัมน์เป็น UNIQUE) */
async function uniqueSlug(db, base, excludeId = null) {
  let slug = base || 'charm';
  let n = 2;
  for (;;) {
    const row = await db.product.findUnique({ where: { slug }, select: { id: true } });
    if (!row || row.id === excludeId) return slug;
    slug = `${base}-${n++}`;
  }
}

const findProducts = (where) => prisma.product.findMany({ where, include: PRODUCT_INCLUDE, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
const findOrders = () => prisma.order.findMany({ include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' } });
const findArticles = (where) => prisma.journalArticle.findMany({ where, orderBy: { sortOrder: 'asc' } });
const findFaq = () => prisma.faq.findMany({ orderBy: { sortOrder: 'asc' } });
const productById = async (id) => toProduct(await prisma.product.findUniqueOrThrow({ where: { id }, include: PRODUCT_INCLUDE }));

const movement = (db, data) => db.stockMovement.create({ data });

/* ═══════════════════════════ auth ═══════════════════════════ */

router.get('/auth/status', async (req, res) => {
  const user = await resolveSession(req.cookies?.[SESSION_COOKIE]);
  res.json({ hasAccount: await hasAccount(), user: user ? { username: user.username, lastLoginAt: user.lastLoginAt } : null });
});

router.post('/auth/setup', async (req, res) => {
  const result = await createAccount(req.body?.username, req.body?.password);
  if (!result.ok) return res.status(400).json({ error: result.error });

  // สร้างบัญชีเสร็จให้เข้าใช้งานต่อได้เลย
  const token = await createSession(result.user.id, req.get('user-agent'));
  res.cookie(SESSION_COOKIE, token.token, cookieOptions(token.expiresAt));
  res.json({ user: result.user });
});

router.post('/auth/login', async (req, res) => {
  const result = await login(req.body?.username, req.body?.password, req.ip, req.get('user-agent'));
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.cookie(SESSION_COOKIE, result.token.token, cookieOptions(result.token.expiresAt));
  res.json({ user: result.user });
});

router.post('/auth/logout', async (req, res) => {
  await destroySession(req.cookies?.[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.json({ ok: true });
});

router.post('/auth/password', requireAuth, async (req, res) => {
  const result = await changePassword(req.user.id, req.body?.current, req.body?.next);
  if (!result.ok) return res.status(400).json({ error: result.error });
  // เซสชันเดิมถูกล้างทั้งหมดแล้ว ออกใบใหม่ให้เครื่องนี้เพื่อไม่ให้หลุดออกกลางคัน
  const token = await createSession(req.user.id, req.get('user-agent'));
  res.cookie(SESSION_COOKIE, token.token, cookieOptions(token.expiresAt));
  res.json({ ok: true });
});

/* ═══════════════════ ข้อมูลสาธารณะสำหรับหน้าร้าน ═══════════════════ */

router.get('/storefront', async (_req, res) => {
  const [products, journal, faq, about, settings] = await Promise.all([
    findProducts({ active: true }), findArticles({ published: true }), findFaq(), getDocument('about'), getSettings(),
  ]);
  res.json({
    products: products.map(toProduct),
    journal: journal.map(toArticle),
    faq: faq.map(toFaq),
    about,
    settings: publicSettings(settings),
  });
});

/** หน้าร้านไม่จำเป็นต้องรู้ทุกอย่างในตั้งค่า ส่งไปเฉพาะที่ใช้แสดงผล */
function publicSettings(s) {
  return {
    storeName: s.storeName, tagline: s.tagline, email: s.email, phone: s.phone,
    address: s.address, announcement: s.announcement,
    shippingFee: s.shippingFee, freeShippingThreshold: s.freeShippingThreshold,
    braceletBasePrice: s.braceletBasePrice ?? 390000,
    rates: s.rates,
  };
}

/** Uploaded product photos. */
router.get('/media/:id', async (req, res) => {
  const media = await prisma.media.findUnique({ where: { id: str(req.params.id, 64) } });
  if (!media) return res.status(404).json({ error: 'ไม่พบไฟล์' });
  res.setHeader('Content-Type', media.contentType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(media.data));
});

/**
 * รับคำสั่งซื้อจากหน้าร้าน — เปิดสาธารณะโดยตั้งใจ
 *
 * จุดสำคัญ: **ราคาคำนวณใหม่ทั้งหมดจากฐานข้อมูล ไม่เชื่อตัวเลขที่ client ส่งมา**
 * ถ้าเชื่อ ลูกค้าจะแก้ราคาใน DevTools แล้วซื้อของ 500,000 ด้วยเงิน 1 บาทได้
 * และตัดสต็อกใน transaction เดียวกัน เพื่อไม่ให้ขายเกินตอนมีคนสั่งพร้อมกัน
 */
const orderHits = new Map();   // ip -> timestamps (จำกัดความถี่ของ endpoint สาธารณะ)
function orderRateLimited(ip) {
  const max = Number(process.env.ORDER_RATE_LIMIT ?? 20);
  const windowMs = 10 * 60 * 1000;
  const now = Date.now();
  const hits = (orderHits.get(ip) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  orderHits.set(ip, hits);
  if (orderHits.size > 5000) for (const [k, v] of orderHits) if (!v.some((t) => now - t < windowMs)) orderHits.delete(k);
  return hits.length > max;
}

/** Shape-checks the cart. Nothing here reads prices or stock. */
function parseLines(incoming) {
  return incoming.map((raw) => {
    const quantity = Number(raw?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw httpError(400, 'จำนวนสินค้าต้องเป็นจำนวนเต็ม 1–99');

    if (raw.type === 'custom-bracelet') {
      const b = raw.bracelet ?? {};
      const linkCount = Number(b.linkCount);
      if (!Number.isInteger(linkCount) || linkCount < 1 || linkCount > 40) throw httpError(400, 'จำนวนข้อสร้อยต้องเป็น 1–40');
      const links = new Map();
      const seen = new Set();
      for (const l of Array.isArray(b.links) ? b.links : []) {
        const pos = Number(l?.position);
        if (!Number.isInteger(pos) || pos < 1 || pos > linkCount) throw httpError(400, `ตำแหน่งข้อสร้อยไม่ถูกต้อง: ${str(l?.position, 10)}`);
        if (seen.has(pos)) throw httpError(400, `ตำแหน่งข้อที่ ${pos} ซ้ำ`);
        seen.add(pos);
        if (l.productId != null && l.productId !== '') links.set(pos, str(l.productId, 100));
      }
      return { type: 'custom-bracelet', quantity, linkCount, links, finishId: str(b.finishId, 40) || 'gold', finishLabel: str(b.finishLabel, 80) };
    }
    if (raw.type === 'charm' || raw.type === undefined) return { type: 'charm', quantity, productId: str(raw.productId, 100) };
    throw httpError(400, 'ประเภทรายการสินค้าไม่ถูกต้อง');
  });
}

async function placeOrder(tx, { lines, customer, payCurrency, idemKey }) {
  if (idemKey) {
    // serialises retries of the same submission, even when they arrive at the same moment
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${idemKey}, 0))`;
    const dup = await tx.order.findUnique({ where: { idempotencyKey: idemKey }, include: { payment: true } });
    if (dup) return { code: dup.code, total: Number(dup.total), status: legacyStatus(dup), duplicate: true };
  }

  const settings = await getSettings(tx);
  const basePrice = new Prisma.Decimal(money(settings.braceletBasePrice ?? 390000) ?? 390000);

  // how many units of each product / base the whole order needs
  const demand = new Map();
  const baseDemand = new Map();
  const need = (map, id, n) => map.set(id, (map.get(id) ?? 0) + n);
  for (const line of lines) {
    if (line.type === 'charm') { need(demand, line.productId, line.quantity); continue; }
    need(baseDemand, line.finishId, line.quantity);
    for (const id of line.links.values()) need(demand, id, line.quantity);   // ชาร์ม 1 ข้อ = 1 ชิ้น × จำนวนเส้น
  }

  const found = new Map((await tx.product.findMany({ where: { id: { in: [...demand.keys()] }, active: true } })).map((p) => [p.id, p]));
  for (const line of lines) {
    if (line.type === 'charm') {
      if (!found.has(line.productId)) throw httpError(400, `ไม่พบสินค้ารหัส ${str(line.productId, 60)} หรือสินค้าถูกปิดการขาย`);
    } else {
      for (const [pos, id] of line.links) if (!found.has(id)) throw httpError(400, `ชาร์มของข้อที่ ${pos} ไม่พบหรือปิดการขายแล้ว`);
    }
  }

  // Conditional updates lock each row; sorted order prevents deadlocks between concurrent checkouts.
  const now = new Date();
  const movements = [];
  const stocked = new Map();   // productId -> row as locked for this order
  for (const [id, qty] of [...demand].sort(([a], [b]) => a.localeCompare(b))) {
    const [row] = await tx.$queryRaw`
      UPDATE products SET stock = stock - ${qty}::int, updated_at = ${now}
      WHERE id = ${id} AND active AND stock >= ${qty}::int
      RETURNING id, name, price, sku, image, stock`;
    if (!row) {
      const left = (await tx.product.findUnique({ where: { id }, select: { stock: true } }))?.stock ?? 0;
      throw httpError(409, `"${found.get(id).name}" เหลือเพียง ${left} ชิ้น (ต้องการ ${qty})`);
    }
    stocked.set(id, row);
    movements.push({ productId: id, itemName: row.name, delta: -qty, stockAfter: row.stock, reason: 'order' });
  }

  for (const [finishId, qty] of [...baseDemand].sort(([a], [b]) => a.localeCompare(b))) {
    const base = await tx.braceletBase.findUnique({ where: { finishId } });
    if (!base?.active) throw httpError(400, `ไม่พบสร้อยสีนี้หรือปิดการขายแล้ว: ${finishId}`);
    if (base.stock === null) continue;   // not stock-tracked
    const [row] = await tx.$queryRaw`
      UPDATE bracelet_bases SET stock = stock - ${qty}::int, updated_at = ${now}
      WHERE finish_id = ${finishId} AND active AND stock >= ${qty}::int
      RETURNING label, stock`;
    if (!row) throw httpError(409, `สร้อยสี "${base.label}" เหลือไม่พอ (ต้องการ ${qty})`);
    movements.push({ braceletBaseId: finishId, itemName: `${row.label} bracelet base`, delta: -qty, stockAfter: row.stock, reason: 'order' });
  }

  // ── ราคาจาก DB เท่านั้น ──
  let subtotal = new Prisma.Decimal(0);
  const items = lines.map((line, position) => {
    let item;
    if (line.type === 'charm') {
      const p = stocked.get(line.productId);
      item = { type: 'charm', productId: p.id, name: p.name, sku: p.sku, image: p.image, unitPrice: new Prisma.Decimal(p.price) };
    } else {
      const charms = [...line.links].sort(([a], [b]) => a - b).map(([pos, id]) => {
        const p = stocked.get(id);
        return { position: pos, productId: p.id, charmName: p.name, charmSku: p.sku, image: p.image, unitPrice: new Prisma.Decimal(p.price) };
      });
      item = {
        type: 'custom-bracelet', name: 'Custom Italian Charm Bracelet', image: charms.find((c) => c.image)?.image ?? null,
        unitPrice: charms.reduce((sum, c) => sum.plus(c.unitPrice), basePrice),
        bracelet: { create: { finishId: line.finishId, finishLabel: line.finishLabel, linkCount: line.linkCount, basePrice, items: { create: charms } } },
      };
    }
    subtotal = subtotal.plus(item.unitPrice.times(line.quantity));
    return { ...item, position, quantity: line.quantity, lineRef: crypto.randomUUID() };
  });

  const shipping = subtotal.gte(settings.freeShippingThreshold) ? new Prisma.Decimal(0) : new Prisma.Decimal(settings.shippingFee);
  const total = subtotal.plus(shipping);
  const [{ seq }] = await tx.$queryRaw`SELECT nextval('order_code_seq')::int AS seq`;
  const order = await tx.order.create({
    data: {
      id: crypto.randomUUID(),
      code: `P2049-${String(seq).padStart(6, '0')}`,
      customerId: await upsertCustomer(tx, customer),
      ...customer,
      subtotal, shipping, total,
      payCurrency: settings.rates.some((r) => r.code === payCurrency) ? payCurrency : 'VND',
      idempotencyKey: idemKey || null,
      stockDeducted: true,
      createdAt: now, updatedAt: now,
      items: { create: items },
      // ยังไม่มี payment gateway จริง: ทุกออร์เดอร์สาธารณะเป็น COD และยังไม่จ่าย ไม่รับค่าจาก client
      payment: { create: { method: COD, amount: total } },
      shipment: { create: { fee: shipping } },
      history: { create: { toStatus: 'pending', paymentStatus: 'unpaid' } },
    },
  });
  await tx.stockMovement.createMany({ data: movements.map((m) => ({ ...m, orderId: order.id })) });

  return { code: order.code, total: Number(total), status: 'pending', duplicate: false };
}

router.post('/orders', async (req, res) => {
  if (orderRateLimited(req.ip)) return res.status(429).json({ error: 'ส่งคำสั่งซื้อถี่เกินไป กรุณาลองใหม่ภายหลัง' });
  const body = req.body ?? {};
  const c = body.customer ?? {};
  const required = ['firstName', 'lastName', 'email', 'phone', 'address', 'city'];
  const missing = required.filter((f) => !str(c[f]).trim());
  if (missing.length) return res.status(400).json({ error: `ข้อมูลผู้รับไม่ครบ: ${missing.join(', ')}` });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(c.email))) return res.status(400).json({ error: 'อีเมลไม่ถูกต้อง' });

  const incoming = Array.isArray(body.lines) ? body.lines : [];
  if (!incoming.length) return res.status(400).json({ error: 'ไม่มีรายการสินค้าในคำสั่งซื้อ' });
  if (incoming.length > 50) return res.status(400).json({ error: 'จำนวนรายการเกินกำหนด' });

  const idemRaw = req.get('Idempotency-Key') ?? body.idempotencyKey;
  const idemKey = idemRaw ? str(idemRaw, 80).trim() : '';
  if (idemRaw && !/^[A-Za-z0-9_-]{8,80}$/.test(idemKey)) return res.status(400).json({ error: 'Idempotency key ไม่ถูกต้อง' });

  const request = {
    lines: parseLines(incoming),
    payCurrency: str(body.payCurrency, 10),
    idemKey,
    customer: {
      firstName: str(c.firstName, 80).trim(), lastName: str(c.lastName, 80).trim(),
      email: str(c.email, 160).trim(), phone: str(c.phone, 40).trim(),
      address: str(c.address, 300).trim(), city: str(c.city, 120).trim(),
      note: str(c.note, 500).trim() || null,
    },
  };

  const { duplicate, ...order } = await prisma.$transaction((tx) => placeOrder(tx, request));
  res.status(duplicate ? 200 : 201).json({ ...order, paymentMethod: COD, duplicate });
});

/* ═══════════════════ ต่อจากนี้ต้องเข้าสู่ระบบทั้งหมด ═══════════════════ */

router.use(requireAuth);

/** Audit trail of successful admin changes (who, what, which record — never request bodies). */
router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => {
      if (res.statusCode >= 300) return;
      const [, resource = '', id] = req.path.split('/');
      prisma.auditLog.create({ data: { userId: req.user.id, action: `${req.method} /${resource}`, entityId: id?.slice(0, 100) ?? null } })
        .catch((err) => console.error('[audit]', err.message));
    });
  }
  next();
});

/** ภาพรวมทั้งก้อนสำหรับหน้า admin — ร้านขนาดนี้ส่งทีเดียวจบเร็วกว่ายิงหลายรอบ */
router.get('/db', async (_req, res) => {
  const [products, orders, journal, faq, about, settings, demo, braceletBases] = await Promise.all([
    findProducts({}), findOrders(), findArticles({}), findFaq(), getDocument('about'), getSettings(),
    prisma.order.count({ where: { isDemo: true } }),
    prisma.braceletBase.findMany({ orderBy: { finishId: 'asc' } }),
  ]);
  res.json({
    products: products.map(toProduct),
    orders: orders.map(toOrder),
    journal: journal.map(toArticle),
    faq: faq.map(toFaq),
    about,
    settings,
    braceletBases: braceletBases.map(({ finishId, label, stock, active }) => ({ finishId, label, stock, active })),
    demoDataPresent: demo > 0,
  });
});

/* ───────────── สินค้า ───────────── */

router.post('/products', async (req, res) => {
  const parsed = await validateProduct(req.body ?? {});
  if (!parsed.ok) return res.status(400).json({ error: parsed.errors.join(' · ') });
  const { data, slug, gallery } = parsed.value;
  const id = `charm-${crypto.randomUUID()}`;

  await prisma.$transaction(async (tx) => {
    const max = await tx.product.aggregate({ _max: { sortOrder: true } });
    await tx.product.create({
      data: {
        ...data, id, slug: await uniqueSlug(tx, slug), sortOrder: (max._max.sortOrder ?? -1) + 1,
        images: { create: gallery.map((url, position) => ({ url, position })) },
      },
    });
    if (data.stock) await movement(tx, { productId: id, itemName: data.name, delta: data.stock, stockAfter: data.stock, reason: 'initial' });
  });

  res.status(201).json(await productById(id));
});

/** Row lock so a stock change and its ledger entry stay consistent with concurrent checkouts. */
async function lockProduct(tx, id) {
  const [row] = await tx.$queryRaw`SELECT id, name, stock FROM products WHERE id = ${id} FOR UPDATE`;
  if (!row) throw httpError(404, 'ไม่พบสินค้า');
  return row;
}
const recordAdjustment = (tx, before, stock) => (stock === before.stock ? null
  : movement(tx, { productId: before.id, itemName: before.name, delta: stock - before.stock, stockAfter: stock, reason: 'adjustment' }));

router.put('/products/:id', async (req, res) => {
  const id = str(req.params.id, 100);
  if (!await prisma.product.count({ where: { id } })) return res.status(404).json({ error: 'ไม่พบสินค้า' });

  const parsed = await validateProduct(req.body ?? {});
  if (!parsed.ok) return res.status(400).json({ error: parsed.errors.join(' · ') });
  const { data, slug, gallery } = parsed.value;

  await prisma.$transaction(async (tx) => {
    const before = await lockProduct(tx, id);
    await tx.productImage.deleteMany({ where: { productId: id } });
    await tx.product.update({
      where: { id },
      data: {
        ...data, slug: await uniqueSlug(tx, slug, id), updatedAt: new Date(),
        images: { create: gallery.map((url, position) => ({ url, position })) },
      },
    });
    await recordAdjustment(tx, before, data.stock);
  });

  res.json(await productById(id));
});

/** แก้เฉพาะบางฟิลด์ — ใช้กับช่องสต็อกในตารางและสวิตช์เปิด/ปิด */
router.patch('/products/:id', async (req, res) => {
  const id = str(req.params.id, 100);
  const { stock, stockDelta, active } = req.body ?? {};

  await prisma.$transaction(async (tx) => {
    const before = await lockProduct(tx, id);
    const data = {};
    if (stock !== undefined) {
      data.stock = money(stock, MAX_STOCK);
      if (data.stock === null) throw httpError(400, 'สต็อกต้องเป็นจำนวนเต็มไม่ติดลบ');
    } else if (stockDelta !== undefined) {
      if (!Number.isInteger(stockDelta)) throw httpError(400, 'สต็อกต้องเป็นจำนวนเต็ม');
      data.stock = Math.min(MAX_STOCK, Math.max(0, before.stock + stockDelta));
    }
    if (active !== undefined) data.active = bool(active);
    if (!Object.keys(data).length) throw httpError(400, 'ไม่มีฟิลด์ที่จะแก้ไข');

    await tx.product.update({ where: { id }, data: { ...data, updatedAt: new Date() } });
    if (data.stock !== undefined) await recordAdjustment(tx, before, data.stock);
  });

  res.json(await productById(id));
});

router.delete('/products/:id', async (req, res) => {
  // order history keeps its own name/price snapshot, so it survives the delete
  const { count } = await prisma.product.deleteMany({ where: { id: str(req.params.id, 100) } });
  if (!count) return res.status(404).json({ error: 'ไม่พบสินค้า' });
  res.json({ ok: true });
});

router.put('/bracelet-bases/:finishId', async (req, res) => {
  const finishId = str(req.params.finishId, 40);
  const data = {};
  if (req.body?.stock !== undefined) {
    data.stock = req.body.stock === null || req.body.stock === '' ? null : money(req.body.stock, MAX_STOCK);
    if (data.stock === null && req.body.stock !== null && req.body.stock !== '') return res.status(400).json({ error: 'สต็อกต้องเป็นจำนวนเต็มไม่ติดลบ' });
  }
  if (req.body?.active !== undefined) data.active = bool(req.body.active);

  const base = await prisma.$transaction(async (tx) => {
    const [before] = await tx.$queryRaw`SELECT stock, label FROM bracelet_bases WHERE finish_id = ${finishId} FOR UPDATE`;
    if (!before) throw httpError(404, 'ไม่พบสร้อยสีนี้');
    const after = await tx.braceletBase.update({ where: { finishId }, data });
    if (after.stock !== null && after.stock !== before.stock) {
      await movement(tx, { braceletBaseId: finishId, itemName: `${before.label} bracelet base`, delta: after.stock - (before.stock ?? 0), stockAfter: after.stock, reason: 'adjustment' });
    }
    return after;
  });
  res.json({ finishId: base.finishId, label: base.label, stock: base.stock, active: base.active });
});

router.post('/uploads', express.raw({ type: ['image/*'], limit: '2mb' }), async (req, res) => {
  const data = req.body;
  // trust the bytes, not the Content-Type header
  const contentType = !Buffer.isBuffer(data) || data.length < 12 ? null
    : data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : data.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
    : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
    : null;
  if (!contentType) return res.status(400).json({ error: 'รองรับเฉพาะรูป PNG, JPEG หรือ WebP ขนาดไม่เกิน 2 MB' });
  const id = crypto.randomUUID();
  await prisma.media.create({ data: { id, contentType, data } });
  res.status(201).json({ url: `/api/media/${id}` });
});

/* ───────────── คำสั่งซื้อ ───────────── */

/** คืนสต็อกของออร์เดอร์ที่ถูกตัดไปแล้ว — ทำได้ครั้งเดียว (stock_restored) */
async function restoreStock(tx, order) {
  if (!order.stockDeducted || order.stockRestored) return;
  const back = new Map();
  const add = (id, n) => { if (id) back.set(id, (back.get(id) ?? 0) + n); };
  for (const item of order.items) {
    if (item.bracelet) for (const k of item.bracelet.items) add(k.productId, item.quantity);
    else add(item.productId, item.quantity);
  }
  const now = new Date();
  for (const [id, n] of [...back].sort(([a], [b]) => a.localeCompare(b))) {
    const [row] = await tx.$queryRaw`UPDATE products SET stock = stock + ${n}::int, updated_at = ${now} WHERE id = ${id} RETURNING name, stock`;
    if (row) await movement(tx, { productId: id, orderId: order.id, itemName: row.name, delta: n, stockAfter: row.stock, reason: 'cancel' });
  }
  // bases are only restored if this order actually took them from stock
  const taken = await tx.stockMovement.findMany({ where: { orderId: order.id, reason: 'order', braceletBaseId: { not: null } } });
  for (const m of taken) {
    const [row] = await tx.$queryRaw`
      UPDATE bracelet_bases SET stock = stock + ${-m.delta}::int, updated_at = ${now}
      WHERE finish_id = ${m.braceletBaseId} AND stock IS NOT NULL RETURNING stock`;
    if (row) await movement(tx, { braceletBaseId: m.braceletBaseId, orderId: order.id, itemName: m.itemName, delta: -m.delta, stockAfter: row.stock, reason: 'cancel' });
  }
}

router.patch('/orders/:id', async (req, res) => {
  const id = str(req.params.id, 100);
  const { status, fulfillmentStatus, paymentStatus, internalNote, trackingNumber } = req.body ?? {};
  if (status !== undefined && !STATUSES.includes(status)) return res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
  if (fulfillmentStatus !== undefined && !Object.hasOwn(FULFILLMENT_TRANSITIONS, fulfillmentStatus)) return res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
  if (paymentStatus !== undefined && !PAYMENT_STATUSES.includes(paymentStatus)) return res.status(400).json({ error: 'สถานะการชำระเงินไม่ถูกต้อง' });
  if ([status, fulfillmentStatus, paymentStatus, internalNote, trackingNumber].every((v) => v === undefined)) {
    return res.status(400).json({ error: 'ไม่มีฟิลด์ที่จะแก้ไข' });
  }

  const order = await prisma.$transaction(async (tx) => {
    // lock first: two admins cancelling at once must restore stock only once
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
    const current = await tx.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!current) throw httpError(404, 'ไม่พบคำสั่งซื้อ');

    const now = new Date();
    const currentPayment = current.payment?.status ?? 'unpaid';
    let nextStatus = current.status;
    let nextPayment = currentPayment;
    const refuse = (from, to) => { throw httpError(409, `เปลี่ยนสถานะจาก ${from} เป็น ${to} ไม่ได้`); };

    if (status !== undefined && status !== legacyStatus(current)) {
      // cancelled เป็นสถานะสุดท้าย (สต็อกคืนแล้ว); completed ย้อนกลับไปสถานะก่อนหน้าไม่ได้ ยกเลิกได้อย่างเดียว
      if (!TRANSITIONS[legacyStatus(current)].includes(status)) refuse(legacyStatus(current), status);
      if (status === 'paid') { nextStatus = 'pending'; nextPayment = 'paid'; }
      else if (status === 'pending') { nextStatus = 'pending'; nextPayment = 'unpaid'; }
      else nextStatus = status;
    }
    if (fulfillmentStatus !== undefined && fulfillmentStatus !== nextStatus) {
      if (!FULFILLMENT_TRANSITIONS[current.status].includes(fulfillmentStatus)) refuse(current.status, fulfillmentStatus);
      nextStatus = fulfillmentStatus;
    }
    if (paymentStatus !== undefined && paymentStatus !== nextPayment) {
      if (paymentStatus === 'paid' && nextStatus === 'cancelled') throw httpError(409, 'คำสั่งซื้อที่ยกเลิกแล้วรับชำระไม่ได้');
      if (paymentStatus === 'refunded' && nextPayment !== 'paid') throw httpError(409, 'คืนเงินได้เฉพาะคำสั่งซื้อที่ชำระแล้ว');
      nextPayment = paymentStatus;
    }

    if (nextStatus === 'cancelled' && current.status !== 'cancelled') await restoreStock(tx, current);

    await tx.order.update({
      where: { id },
      data: {
        status: nextStatus,
        updatedAt: now,
        ...(internalNote !== undefined ? { internalNote: str(internalNote, 2000) } : {}),
        ...(nextStatus === 'cancelled' && current.stockDeducted ? { stockRestored: true } : {}),
      },
    });
    if (nextPayment !== currentPayment) {
      const paid = nextPayment === 'paid';
      const data = {
        status: nextPayment,
        ...(nextPayment === 'refunded' ? {} : { paidAt: paid ? now : null, confirmedBy: paid ? req.user.id : null }),
      };
      await tx.payment.upsert({ where: { orderId: id }, create: { orderId: id, method: COD, amount: current.total, ...data }, update: data });
    }
    if (trackingNumber !== undefined || (nextStatus === 'shipped' && current.status !== 'shipped')) {
      const data = {
        ...(trackingNumber !== undefined ? { trackingNumber: str(trackingNumber, 100).trim() } : {}),
        ...(nextStatus === 'shipped' && !current.shipment?.shippedAt ? { shippedAt: now } : {}),
      };
      await tx.shipment.upsert({ where: { orderId: id }, create: { orderId: id, fee: current.shipping, ...data }, update: data });
    }
    if (nextStatus !== current.status || nextPayment !== currentPayment) {
      await tx.orderStatusHistory.create({
        data: { orderId: id, fromStatus: current.status, toStatus: nextStatus, paymentStatus: nextPayment, changedBy: req.user.id },
      });
    }
    return tx.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
  });

  res.json(toOrder(order));
});

/* ───────────── บทความ ───────────── */

const articleData = (body) => ({
  title: str(body?.title, 200).trim(),
  category: str(body?.category, 80),
  summary: str(body?.summary, 500),
  content: str(body?.content, 20000),
  image: str(body?.image, 1000),
  readTime: str(body?.readTime, 40),
  published: bool(body?.published),
});

router.post('/journal', async (req, res) => {
  const data = articleData(req.body);
  if (!data.title) return res.status(400).json({ error: 'ต้องใส่หัวข้อบทความ' });
  const max = await prisma.journalArticle.aggregate({ _max: { sortOrder: true } });
  const row = await prisma.journalArticle.create({ data: { ...data, id: `article-${crypto.randomUUID()}`, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
  res.status(201).json(toArticle(row));
});

router.put('/journal/:id', async (req, res) => {
  const data = articleData(req.body);
  if (!data.title) return res.status(400).json({ error: 'ต้องใส่หัวข้อบทความ' });
  const id = str(req.params.id, 100);
  const { count } = await prisma.journalArticle.updateMany({ where: { id }, data });
  if (!count) return res.status(404).json({ error: 'ไม่พบบทความ' });
  res.json(toArticle(await prisma.journalArticle.findUniqueOrThrow({ where: { id } })));
});

router.delete('/journal/:id', async (req, res) => {
  const { count } = await prisma.journalArticle.deleteMany({ where: { id: str(req.params.id, 100) } });
  if (!count) return res.status(404).json({ error: 'ไม่พบบทความ' });
  res.json({ ok: true });
});

router.post('/journal/reorder', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500) : null;
  if (!ids) return res.status(400).json({ error: 'ต้องส่งลำดับ ids มาเป็น array' });
  await prisma.$transaction(ids.map((id, i) => prisma.journalArticle.updateMany({ where: { id: str(id, 100) }, data: { sortOrder: i } })));
  res.json({ ok: true });
});

/* ───────────── FAQ ───────────── */

router.post('/faq', async (req, res) => {
  const question = str(req.body?.question, 300).trim();
  if (!question) return res.status(400).json({ error: 'ต้องใส่คำถาม' });
  const max = await prisma.faq.aggregate({ _max: { sortOrder: true } });
  const row = await prisma.faq.create({
    data: { id: `faq-${crypto.randomUUID()}`, question, answer: str(req.body?.answer, 5000), sortOrder: (max._max.sortOrder ?? -1) + 1 },
  });
  res.status(201).json(toFaq(row));
});

router.put('/faq/:id', async (req, res) => {
  const question = str(req.body?.question, 300).trim();
  if (!question) return res.status(400).json({ error: 'ต้องใส่คำถาม' });
  const id = str(req.params.id, 100);
  const { count } = await prisma.faq.updateMany({ where: { id }, data: { question, answer: str(req.body?.answer, 5000) } });
  if (!count) return res.status(404).json({ error: 'ไม่พบคำถาม' });
  res.json(toFaq(await prisma.faq.findUniqueOrThrow({ where: { id } })));
});

router.delete('/faq/:id', async (req, res) => {
  const { count } = await prisma.faq.deleteMany({ where: { id: str(req.params.id, 100) } });
  if (!count) return res.status(404).json({ error: 'ไม่พบคำถาม' });
  res.json({ ok: true });
});

/* ───────────── เนื้อหา About / ตั้งค่า ───────────── */

router.put('/about', async (req, res) => {
  const about = {
    kicker: str(req.body?.kicker, 200),
    title: str(req.body?.title, 300),
    storyTitle: str(req.body?.storyTitle, 300),
    storyText: str(req.body?.storyText, 5000),
  };
  await setDocument('about', about);
  res.json(about);
});

router.put('/settings', async (req, res) => {
  const body = req.body ?? {};
  const current = await getSettings();

  const shippingFee = money(body.shippingFee);
  const threshold = money(body.freeShippingThreshold);
  const lowStock = money(body.lowStockThreshold);
  if (shippingFee === null || threshold === null || lowStock === null) {
    return res.status(400).json({ error: 'ค่าจัดส่ง ยอดขั้นต่ำ และเกณฑ์สต็อก ต้องเป็นตัวเลขไม่ติดลบ' });
  }

  const rates = Array.isArray(body.rates) ? body.rates.slice(0, 30) : current.rates;
  for (const rate of rates) {
    const value = Number(rate?.rateFromVND);
    // range of the NUMERIC(24,12) column
    if (!Number.isFinite(value) || value < 1e-12 || value >= 1e11) {
      return res.status(400).json({ error: `อัตราแลกเปลี่ยนของ ${str(rate?.code, 10)} ต้องมากกว่า 0` });
    }
  }
  const codes = rates.map((r) => str(r.code, 10));
  if (codes.some((c) => !c) || new Set(codes).size !== codes.length) return res.status(400).json({ error: 'รหัสสกุลเงินต้องไม่ว่างและไม่ซ้ำ' });
  if (!rates.some((r) => r.code === 'VND' && Number(r.rateFromVND) === 1)) {
    return res.status(400).json({ error: 'อัตราของ VND ต้องเป็น 1 เสมอ (เป็นสกุลอ้างอิง)' });
  }

  const settings = {
    ...current,
    storeName: str(body.storeName, 120),
    tagline: str(body.tagline, 300),
    email: str(body.email, 160),
    phone: str(body.phone, 40),
    address: str(body.address, 300),
    announcement: str(body.announcement, 300),
    shippingFee, freeShippingThreshold: threshold, lowStockThreshold: lowStock,
    rates: rates.map((r) => ({
      code: str(r.code, 10), label: str(r.label, 60), symbol: str(r.symbol, 6),
      rateFromVND: Number(r.rateFromVND),
      decimals: Math.max(0, Math.min(4, Math.round(Number(r.decimals) || 0))),
    })),
  };

  await prisma.$transaction((tx) => saveSettings(tx, settings));
  res.json(await getSettings());
});

/* ───────────── สำรอง / กู้คืน / รีเซ็ต ───────────── */

async function exportData() {
  const [products, orders, journal, faq, about, settings] = await Promise.all([
    findProducts({}), findOrders(), findArticles({}), findFaq(), getDocument('about'), getSettings(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    products: products.map(toProduct),
    orders: orders.map((o) => ({ ...toOrder(o), stockDeducted: o.stockDeducted, stockRestored: o.stockRestored, isDemo: o.isDemo })),
    journal: journal.map(toArticle),
    faq: faq.map(toFaq),
    about,
    settings,
  };
}

router.get('/export', async (_req, res) => res.json(await exportData()));

/** เก็บสำเนาข้อมูลก่อนคำสั่งที่ลบข้อมูล (import / reset) — ไว้กู้คืนได้ถ้ากดผิด (นำกลับด้วย /api/import) */
async function backupBeforeDestructive(tag) {
  const dir = path.resolve(backendRoot, process.env.BACKUP_DIR || 'data/backups');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `pishneefo-${tag}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(await exportData()), { mode: 0o600 });
  return file;
}
const destructiveAllowed = (res) => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DESTRUCTIVE_ADMIN !== '1') {
    res.status(403).json({ error: 'ปิดคำสั่งนี้ใน production (ตั้ง ALLOW_DESTRUCTIVE_ADMIN=1 เพื่อเปิด)' });
    return false;
  }
  return true;
};

async function clearStore(tx) {
  await tx.order.deleteMany();
  await tx.customer.deleteMany();
  await tx.product.deleteMany();
  await tx.journalArticle.deleteMany();
  await tx.faq.deleteMany();
}
const dropOrphanCustomers = () => prisma.customer.deleteMany({ where: { orders: { none: {} } } });

router.post('/import', async (req, res) => {
  if (!destructiveAllowed(res)) return;
  const body = req.body ?? {};
  for (const field of ['products', 'orders', 'journal', 'faq']) {
    if (!Array.isArray(body[field])) return res.status(400).json({ error: `ไฟล์ขาดส่วน "${field}" หรือรูปแบบไม่ถูกต้อง` });
  }
  if (!body.settings || typeof body.settings !== 'object') return res.status(400).json({ error: 'ไฟล์ขาดส่วน "settings"' });

  await backupBeforeDestructive('pre-import');
  try {
    // ไม่แตะตาราง users และ sessions เด็ดขาด — ไฟล์ที่นำเข้าต้องเปลี่ยนรหัสผ่านเราไม่ได้
    await prisma.$transaction(async (tx) => {
      await clearStore(tx);
      const categories = await categoryIds(tx);
      for (const [i, p] of body.products.entries()) await insertProduct(tx, { ...p, id: p.id || `charm-${crypto.randomUUID()}` }, i, categories);
      const products = await productLookup(tx);
      for (const o of body.orders) await insertOrder(tx, o, { isDemo: !!o.isDemo, products });
      await tx.journalArticle.createMany({
        data: body.journal.map((a, i) => ({
          id: a.id, title: a.title, category: a.category ?? '', summary: a.summary ?? '', content: a.content ?? '',
          image: a.image ?? '', readTime: a.readTime ?? '', published: a.published !== false, sortOrder: i,
        })),
      });
      await tx.faq.createMany({ data: body.faq.map((f, i) => ({ id: f.id, question: f.question, answer: f.answer ?? '', sortOrder: i })) });
      if (body.about) await setDocument('about', body.about, tx);
      await saveSettings(tx, body.settings);
      await syncOrderSequence(tx);
    }, { timeout: 120_000 });
  } catch (err) {
    console.error('[import] rejected:', err.code ?? err.name);   // details may contain customer data
    return res.status(400).json({ error: 'ข้อมูลในไฟล์ไม่ถูกต้อง — ไม่มีอะไรถูกเปลี่ยนแปลง' });
  }
  res.json({ ok: true });
});

router.post('/data/clear-demo', async (_req, res) => {
  const { count } = await prisma.order.deleteMany({ where: { isDemo: true } });
  await dropOrphanCustomers();
  res.json({ ok: true, removed: count });
});

router.post('/data/reset', async (_req, res) => {
  if (!destructiveAllowed(res)) return;
  await backupBeforeDestructive('pre-reset');
  await prisma.$transaction(async (tx) => {   // ไม่แตะบัญชีผู้ใช้
    await clearStore(tx);
    await seed(tx, { withDemoOrders: true });
  }, { timeout: 120_000 });
  res.json({ ok: true });
});

/** เติมคำสั่งซื้อตัวอย่างกลับเข้ามา (เผื่ออยากดู dashboard อีกครั้งหลังล้างไปแล้ว) */
router.post('/data/demo-orders', async (_req, res) => {
  await prisma.$transaction(async (tx) => {
    const products = await productLookup(tx);
    for (const o of seedOrders()) {
      if (await tx.order.count({ where: { OR: [{ id: o.id }, { code: o.code }] } })) continue;
      await insertOrder(tx, o, { isDemo: true, products });
    }
    await syncOrderSequence(tx);
  }, { timeout: 60_000 });
  res.json({ ok: true });
});
