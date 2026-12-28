/**
 * SQLite → PostgreSQL data migration.
 *
 *   npm run db:migrate-sqlite                        migrate data/pishneefo.db, then verify
 *   npm run db:migrate-sqlite -- --source <file>     use another SQLite file
 *   npm run db:migrate-sqlite -- --verify-only       compare without writing
 *
 * The SQLite file is opened read-only. Safe to rerun: rows that already exist in PostgreSQL are left
 * exactly as they are (never overwritten), and everything is written in one transaction.
 * Sessions are deliberately not migrated — administrators sign in again.
 */
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import {
  prisma, backendRoot, PRODUCT_INCLUDE, ORDER_INCLUDE, toProduct, toOrder, toArticle, toFaq,
  getDocument, setDocument, getSettings, saveSettings, categoryIds, insertProduct, insertOrder, productLookup, syncOrderSequence,
} from '../server/db.js';

const args = process.argv.slice(2);
const sourceArg = args.indexOf('--source');
const sourcePath = path.resolve(backendRoot, sourceArg >= 0 ? args[sourceArg + 1] : process.env.DB_PATH || 'data/pishneefo.db');
const verifyOnly = args.includes('--verify-only');

/* ───────────── read the source ───────────── */

const sqlite = new Database(sourcePath, { readonly: true, fileMustExist: true });
const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
const all = (table, order = '') => (tables.has(table) ? sqlite.prepare(`SELECT * FROM ${table} ${order}`).all() : []);
const meta = Object.fromEntries(all('meta').map((r) => [r.key, JSON.parse(r.value)]));

const source = {
  users: all('users'),
  products: all('products', 'ORDER BY sort_order, name').map((r) => ({
    id: r.id, slug: r.slug ?? '', name: r.name, price: r.price, originalPrice: r.original_price ?? undefined,
    category: r.category, material: r.material, image: r.image, gallery: JSON.parse(r.gallery),
    shortDescription: r.short_description, description: r.description, sku: r.sku ?? '', stock: r.stock,
    badge: r.badge ?? '', isFeatured: !!r.is_featured, active: !!r.active, createdAt: r.created_at, updatedAt: r.updated_at,
    sortOrder: r.sort_order,
  })),
  orders: all('orders', 'ORDER BY created_at').map((r) => ({
    id: r.id, code: r.code, createdAt: r.created_at, updatedAt: r.updated_at, status: r.status,
    customer: JSON.parse(r.customer), lines: JSON.parse(r.lines), subtotal: r.subtotal, shipping: r.shipping, total: r.total,
    payCurrency: r.pay_currency, paymentMethod: r.payment_method, internalNote: r.internal_note, isDemo: !!r.is_demo,
    idempotencyKey: r.idempotency_key ?? null, stockDeducted: !!r.stock_deducted, stockRestored: !!r.stock_restored,
  })),
  journal: all('journal', 'ORDER BY sort_order').map((r) => ({
    id: r.id, title: r.title, category: r.category, summary: r.summary, content: r.content, image: r.image,
    readTime: r.read_time, published: !!r.published, sortOrder: r.sort_order,
  })),
  faq: all('faq', 'ORDER BY sort_order').map((r) => ({ id: r.id, question: r.question, answer: r.answer, sortOrder: r.sort_order })),
  settings: meta.settings ?? null,
  about: meta.about ?? null,
};
sqlite.close();

/* ───────────── write ───────────── */

async function migrate() {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2049, 3)`;
    const added = { users: 0, products: 0, orders: 0, journal: 0, faq: 0, settings: 0, about: 0 };
    const existing = async (model, field = 'id') => new Set((await tx[model].findMany({ select: { [field]: true } })).map((r) => r[field]));

    const userIds = await existing('user');
    const usernames = await existing('user', 'username');
    for (const u of source.users) {
      if (userIds.has(u.id) || usernames.has(u.username)) continue;
      await tx.user.create({
        data: {
          id: u.id, username: u.username, passwordHash: u.password_hash, salt: u.salt,
          createdAt: new Date(u.created_at), lastLoginAt: u.last_login_at ? new Date(u.last_login_at) : null,
        },
      });
      added.users++;
    }

    const categories = await categoryIds(tx);
    const productIds = await existing('product');
    for (const p of source.products) {
      if (productIds.has(p.id)) continue;
      await insertProduct(tx, p, p.sortOrder, categories);
      if (p.stock > 0) await tx.stockMovement.create({ data: { productId: p.id, itemName: p.name, delta: p.stock, stockAfter: p.stock, reason: 'migration' } });
      added.products++;
    }

    const products = await productLookup(tx);
    const orderIds = await existing('order');
    for (const o of source.orders) {
      if (orderIds.has(o.id)) continue;
      await insertOrder(tx, o, { isDemo: o.isDemo, products });
      added.orders++;
    }
    await syncOrderSequence(tx);

    const articleIds = await existing('journalArticle');
    const articles = source.journal.filter((a) => !articleIds.has(a.id));
    added.journal = (await tx.journalArticle.createMany({ data: articles })).count;
    const faqIds = await existing('faq');
    added.faq = (await tx.faq.createMany({ data: source.faq.filter((f) => !faqIds.has(f.id)) })).count;

    if (source.settings && !await getDocument('settings', tx)) { await saveSettings(tx, source.settings); added.settings = 1; }
    if (source.about && !await getDocument('about', tx)) { await setDocument('about', source.about, tx); added.about = 1; }
    return added;
  }, { timeout: 300_000, maxWait: 20_000 });
}

/* ───────────── verify ───────────── */

/** Drops undefined / null so "absent" and "empty" compare equal. */
const clean = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (x === null ? undefined : x)));
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k]]));
const PRODUCT_KEYS = ['slug', 'name', 'price', 'originalPrice', 'category', 'material', 'image', 'gallery', 'shortDescription', 'description', 'sku', 'stock', 'badge', 'isFeatured', 'active', 'createdAt', 'updatedAt'];
const ORDER_KEYS = ['code', 'createdAt', 'updatedAt', 'status', 'subtotal', 'shipping', 'total', 'payCurrency', 'paymentMethod', 'internalNote'];
const orderShape = (o) => ({
  ...pick(o, ORDER_KEYS),
  customer: pick(o.customer, ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'note']),
  lines: o.lines.map((l) => ({
    ...pick(l, ['id', 'type', 'name', 'sku', 'image', 'quantity', 'unitPrice']),
    bracelet: l.bracelet && {
      ...pick(l.bracelet, ['finishId', 'finishLabel', 'linkCount', 'basePrice']),
      links: l.bracelet.links.filter((k) => k.charmName).map((k) => pick(k, ['position', 'charmName', 'charmSku', 'image'])),
    },
  })),
});

async function verify() {
  const [users, products, orders, journal, faq, settings, about] = await Promise.all([
    prisma.user.findMany(),
    prisma.product.findMany({ include: PRODUCT_INCLUDE }),
    prisma.order.findMany({ include: ORDER_INCLUDE }),
    prisma.journalArticle.findMany(),
    prisma.faq.findMany(),
    getSettings(),
    getDocument('about'),
  ]);
  const problems = [];
  const compare = (label, expected, rows, shape, actualShape) => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const item of expected) {
      const row = byId.get(item.id);
      if (!row) problems.push(`${label} ${item.id}: missing`);
      else if (!isDeepStrictEqual(clean(shape(item)), clean(actualShape(row)))) problems.push(`${label} ${item.id}: differs`);
    }
  };
  compare('user', source.users, users,
    (u) => ({ username: u.username, passwordHash: u.password_hash, salt: u.salt }),
    (u) => ({ username: u.username, passwordHash: u.passwordHash, salt: u.salt }));
  compare('product', source.products, products, (p) => pick(p, PRODUCT_KEYS), (r) => pick(toProduct(r), PRODUCT_KEYS));
  compare('order', source.orders, orders,
    (o) => ({ ...orderShape(o), stockDeducted: o.stockDeducted, stockRestored: o.stockRestored }),
    (r) => ({ ...orderShape(toOrder(r)), stockDeducted: r.stockDeducted, stockRestored: r.stockRestored }));
  const contentKeys = ['title', 'category', 'summary', 'content', 'image', 'readTime', 'published'];
  compare('journal', source.journal, journal, (a) => pick(a, contentKeys), (r) => pick(toArticle(r), contentKeys));
  compare('faq', source.faq, faq, (f) => pick(f, ['question', 'answer']), (r) => pick(toFaq(r), ['question', 'answer']));
  if (source.settings && !isDeepStrictEqual(clean(source.settings), clean(settings))) problems.push('settings / exchange rates: differ');
  if (source.about && !isDeepStrictEqual(clean(source.about), clean(about))) problems.push('about content: differs');

  // counts and money totals for the migrated ids
  const sum = (list, f) => list.reduce((s, x) => s + Number(f(x)), 0);
  const migrated = (rows, expected) => { const ids = new Set(expected.map((e) => e.id)); return rows.filter((r) => ids.has(r.id)); };
  const table = {};
  for (const [name, src, dst] of [['users', source.users, users], ['products', source.products, products], ['orders', source.orders, orders], ['journal', source.journal, journal], ['faqs', source.faq, faq]]) {
    table[name] = { sqlite: src.length, 'postgres (matched)': migrated(dst, src).length, 'postgres (total)': dst.length };
  }
  const srcLines = source.orders.flatMap((o) => o.lines);
  const dstLines = migrated(orders, source.orders).flatMap((o) => o.items);
  table['order items'] = { sqlite: srcLines.length, 'postgres (matched)': dstLines.length };
  table['inventory units'] = { sqlite: sum(source.products, (p) => p.stock), 'postgres (matched)': sum(migrated(products, source.products), (p) => p.stock) };
  table['sum of prices'] = { sqlite: sum(source.products, (p) => p.price), 'postgres (matched)': sum(migrated(products, source.products), (p) => p.price) };
  table['sum of order totals'] = { sqlite: sum(source.orders, (o) => o.total), 'postgres (matched)': sum(migrated(orders, source.orders), (o) => o.total) };
  console.table(table);
  return problems;
}

try {
  console.log(`Source (read-only): ${sourcePath}`);
  if (!verifyOnly) console.log('Rows added by this run:', await migrate());
  const problems = await verify();
  if (problems.length) {
    console.error(`VERIFICATION FOUND ${problems.length} DIFFERENCE(S) (expected only if PostgreSQL was edited after migrating):`);
    for (const p of problems.slice(0, 40)) console.error('  -', p);
    process.exitCode = 1;
  } else {
    console.log('VERIFIED: every SQLite record is present in PostgreSQL with matching values and relationships.');
  }
} catch (err) {
  console.error('Migration failed; nothing was written.', err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
