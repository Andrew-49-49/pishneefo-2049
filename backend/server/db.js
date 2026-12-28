import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { seedOrders, seedProducts, DEFAULT_SETTINGS, DEFAULT_ABOUT, DEFAULT_JOURNAL, DEFAULT_FAQ } from './seed-data.js';

export { Prisma };

export const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Variables already in the environment always win over backend/.env.
try { process.loadEnvFile(path.join(backendRoot, '.env')); } catch (err) { if (err.code !== 'ENOENT') throw err; }

/** One shared client; Prisma keeps a connection pool behind it. */
function createClient() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Add it to backend/.env (see backend/.env.example).');
  let url;
  try { url = new URL(process.env.DATABASE_URL); } catch { throw new Error('DATABASE_URL is not a valid PostgreSQL URL.'); } // never echo the value
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', String(Number(process.env.DB_POOL_SIZE) || 10));
  if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '20');
  return new PrismaClient({ datasourceUrl: url.toString(), transactionOptions: { maxWait: 10_000, timeout: 20_000 } });
}

export const prisma = createClient();

export const COD = 'Cash on delivery (COD)';

/* ─────────────────────────── settings ─────────────────────────── */

export async function getDocument(key, db = prisma) {
  return (await db.setting.findUnique({ where: { key } }))?.value ?? null;
}

export async function setDocument(key, value, db = prisma) {
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Store settings + exchange rates, in the shape the API has always returned. */
export async function getSettings(db = prisma) {
  const base = (await getDocument('settings', db)) ?? {};
  const rates = await db.exchangeRate.findMany({ orderBy: { sortOrder: 'asc' } });
  return {
    ...base,
    rates: rates.map((r) => ({ code: r.code, label: r.label, symbol: r.symbol, rateFromVND: Number(r.rateFromVnd), decimals: r.decimals })),
  };
}

/** Call inside a transaction: replaces the rate table. */
export async function saveSettings(db, { rates = [], ...base }) {
  await setDocument('settings', base, db);
  await db.exchangeRate.deleteMany();
  await db.exchangeRate.createMany({
    data: rates.map((r, i) => ({
      code: r.code, label: r.label ?? '', symbol: r.symbol ?? '', rateFromVnd: String(r.rateFromVND), decimals: r.decimals ?? 0, sortOrder: i,
    })),
  });
}

/* ─────────────────────────── API shapes ─────────────────────────── */

export const PRODUCT_INCLUDE = { category: true, images: { orderBy: { position: 'asc' } } };

export const toProduct = (p) => ({
  id: p.id,
  slug: p.slug ?? '',
  name: p.name,
  price: Number(p.price),
  originalPrice: p.originalPrice === null ? undefined : Number(p.originalPrice),
  category: p.category.name,
  material: p.material,
  image: p.image,
  gallery: p.images.map((i) => i.url),
  shortDescription: p.shortDescription,
  description: p.description,
  sku: p.sku ?? '',
  stock: p.stock,
  badge: p.badge ?? '',
  isFeatured: p.isFeatured,
  active: p.active,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

export const ORDER_INCLUDE = {
  items: { orderBy: { position: 'asc' }, include: { bracelet: { include: { items: true } } } },
  payment: true,
  shipment: true,
};

/** The single `status` the existing clients understand: a confirmed payment on an unshipped order reads as "paid". */
export const legacyStatus = (o) =>
  (o.status === 'pending' || o.status === 'assembling') ? (o.payment?.status === 'paid' ? 'paid' : 'pending') : o.status;

function toLine(item) {
  const line = {
    id: item.lineRef,
    type: item.type,
    productId: item.productId ?? undefined,
    name: item.name,
    sku: item.sku ?? undefined,
    image: item.image ?? undefined,
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
  };
  const b = item.bracelet;
  if (b) {
    const byPosition = new Map(b.items.map((k) => [k.position, k]));
    line.bracelet = {
      finishId: b.finishId,
      finishLabel: b.finishLabel,
      linkCount: b.linkCount,
      basePrice: Number(b.basePrice),
      links: Array.from({ length: b.linkCount }, (_, i) => {
        const k = byPosition.get(i + 1);
        return k
          ? { position: i + 1, productId: k.productId ?? undefined, charmName: k.charmName, charmSku: k.charmSku ?? undefined, image: k.image ?? undefined }
          : { position: i + 1, charmName: null };
      }),
    };
  }
  return line;
}

export const toOrder = (o) => ({
  id: o.id,
  code: o.code,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
  status: legacyStatus(o),
  fulfillmentStatus: o.status,
  paymentStatus: o.payment?.status ?? 'unpaid',
  trackingNumber: o.shipment?.trackingNumber ?? '',
  customer: {
    firstName: o.firstName, lastName: o.lastName, email: o.email, phone: o.phone,
    address: o.address, city: o.city, note: o.note ?? undefined,
  },
  lines: o.items.map(toLine),
  subtotal: Number(o.subtotal),
  shipping: Number(o.shipping),
  total: Number(o.total),
  payCurrency: o.payCurrency,
  paymentMethod: o.payment?.method ?? COD,
  internalNote: o.internalNote,
});

export const toArticle = (r) => ({
  id: r.id, title: r.title, category: r.category, summary: r.summary, content: r.content,
  image: r.image, readTime: r.readTime, published: r.published,
});

export const toFaq = (r) => ({ id: r.id, question: r.question, answer: r.answer });

/* ───────────── writers shared by seed, import and the SQLite migration ───────────── */

const date = (v) => (v ? new Date(v) : new Date());

export async function categoryIds(db = prisma) {
  return new Map((await db.category.findMany()).map((c) => [c.name, c.id]));
}

/** `p` uses the API product shape. */
export async function insertProduct(db, p, sortOrder, categories) {
  let categoryId = categories.get(p.category);
  if (!categoryId) {
    categoryId = (await db.category.create({ data: { name: p.category, sortOrder: categories.size } })).id;
    categories.set(p.category, categoryId);
  }
  return db.product.create({
    data: {
      id: p.id,
      slug: p.slug || null,
      name: p.name,
      price: String(p.price),
      originalPrice: p.originalPrice ? String(p.originalPrice) : null,
      categoryId,
      material: p.material,
      image: p.image ?? '',
      shortDescription: p.shortDescription ?? '',
      description: p.description ?? '',
      sku: p.sku || null,
      stock: p.stock ?? 0,
      badge: p.badge || null,
      isFeatured: !!p.isFeatured,
      active: p.active !== false,
      sortOrder,
      createdAt: date(p.createdAt),
      updatedAt: date(p.updatedAt),
      images: { create: (p.gallery ?? []).map((url, position) => ({ url, position })) },
    },
  });
}

/** Guest customer keyed by email; safe under concurrency. */
export async function upsertCustomer(db, { firstName = '', lastName = '', email = '', phone = '' }) {
  const key = email.trim().toLowerCase();
  if (!key) return null;
  const [row] = await db.$queryRaw`
    INSERT INTO customers (id, email, first_name, last_name, phone, created_at, updated_at)
    VALUES (${crypto.randomUUID()}, ${key}, ${firstName}, ${lastName}, ${phone}, now(), now())
    ON CONFLICT (email) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, phone = excluded.phone, updated_at = now()
    RETURNING id`;
  return row.id;
}

/** What order items may point at, so snapshots of deleted products stay importable. */
export async function productLookup(db = prisma) {
  const rows = await db.product.findMany({ select: { id: true, sku: true } });
  return { ids: new Set(rows.map((r) => r.id)), bySku: new Map(rows.filter((r) => r.sku).map((r) => [r.sku, r.id])) };
}

/** `o` uses the API order shape (both the old single-`status` form and the current export). */
export async function insertOrder(db, o, { isDemo = false, products }) {
  const ref = (id, sku) => (products.ids.has(id) ? id : products.bySku.get(sku) ?? null);
  const status = o.fulfillmentStatus ?? (o.status === 'paid' ? 'pending' : o.status);
  // Never assume money was received: only an explicit "paid" record counts.
  const paymentStatus = o.paymentStatus ?? (o.status === 'paid' ? 'paid' : 'unpaid');
  const c = o.customer ?? {};
  const createdAt = date(o.createdAt);
  const updatedAt = date(o.updatedAt ?? o.createdAt);
  return db.order.create({
    data: {
      id: o.id ?? crypto.randomUUID(),
      code: o.code,
      customerId: await upsertCustomer(db, c),
      firstName: c.firstName ?? '', lastName: c.lastName ?? '', email: c.email ?? '', phone: c.phone ?? '',
      address: c.address ?? '', city: c.city ?? '', note: c.note ?? null,
      status,
      subtotal: String(o.subtotal), shipping: String(o.shipping), total: String(o.total),
      payCurrency: o.payCurrency ?? 'VND',
      internalNote: o.internalNote ?? '',
      isDemo,
      idempotencyKey: o.idempotencyKey ?? null,
      stockDeducted: !!o.stockDeducted,
      stockRestored: !!o.stockRestored,
      createdAt, updatedAt,
      items: {
        create: (o.lines ?? []).map((l, position) => ({
          lineRef: l.id ?? crypto.randomUUID(),
          position,
          type: l.type ?? 'charm',
          productId: l.type === 'custom-bracelet' ? null : ref(l.productId, l.sku),
          name: l.name, sku: l.sku ?? null, image: l.image ?? null,
          quantity: l.quantity, unitPrice: String(l.unitPrice),
          bracelet: l.bracelet ? {
            create: {
              finishId: l.bracelet.finishId ?? '', finishLabel: l.bracelet.finishLabel ?? '',
              linkCount: l.bracelet.linkCount, basePrice: String(l.bracelet.basePrice),
              items: {
                create: (l.bracelet.links ?? []).filter((k) => k.charmName || k.productId).map((k) => ({
                  position: k.position, productId: ref(k.productId, k.charmSku),
                  charmName: k.charmName ?? '', charmSku: k.charmSku ?? null, image: k.image ?? null,
                })),
              },
            },
          } : undefined,
        })),
      },
      payment: {
        create: {
          method: o.paymentMethod ?? COD, status: paymentStatus, amount: String(o.total),
          paidAt: paymentStatus === 'paid' ? updatedAt : null, createdAt, updatedAt,
        },
      },
      shipment: { create: { fee: String(o.shipping), trackingNumber: o.trackingNumber ?? '', createdAt, updatedAt } },
      history: { create: { toStatus: status, paymentStatus, createdAt: updatedAt } },
    },
  });
}

/** Keeps the next order code above every code already stored. */
export async function syncOrderSequence(db = prisma) {
  await db.$queryRaw`
    SELECT setval('order_code_seq', GREATEST(
      1000,
      (SELECT COALESCE(MAX(CAST(SUBSTRING(code FROM 7) AS BIGINT)), 0) FROM orders WHERE code ~ '^P2049-[0-9]{1,15}$'),
      (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM order_code_seq)
    ))`;
}

/* ─────────────────────────── seed ─────────────────────────── */

/** Fills an empty store with the starter catalogue and content. Never runs against existing data. */
export async function seed(db, { withDemoOrders = true } = {}) {
  const categories = await categoryIds(db);
  for (const [i, p] of seedProducts().entries()) await insertProduct(db, p, i, categories);
  if (withDemoOrders) {
    const products = await productLookup(db);
    for (const o of seedOrders()) await insertOrder(db, o, { isDemo: true, products });
    await syncOrderSequence(db);
  }
  await db.journalArticle.createMany({ data: DEFAULT_JOURNAL.map((a, i) => ({ ...a, published: true, sortOrder: i })) });
  await db.faq.createMany({ data: DEFAULT_FAQ.map((f, i) => ({ ...f, sortOrder: i })) });
  await saveSettings(db, DEFAULT_SETTINGS);
  await setDocument('about', DEFAULT_ABOUT, db);
}

export async function seedIfEmpty(options) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2049, 1)`;
    if (await tx.product.count() > 0 || await tx.setting.count() > 0) return false;
    await seed(tx, options);
    return true;
  }, { timeout: 60_000 });
}

/** ลบ session ที่หมดอายุแล้ว เรียกตอนบูตและเป็นระยะ */
export async function pruneSessions() {
  const { count } = await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return count;
}
