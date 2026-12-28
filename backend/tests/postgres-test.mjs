// Behaviour that matters specifically on PostgreSQL. Runs in a throwaway schema of TEST_DATABASE_URL.
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { withApi } from './test-server.mjs';

const cust = { firstName: 'Pg', lastName: 'Test', email: 'Pg.Test@example.com', phone: '0812345', address: '1 Road', city: 'Vientiane' };
let passed = 0;
const ok = (name) => { passed++; console.log('PASS:', name); };

await withApi(async (base, databaseUrl) => {
  const api = base + '/api';
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const json = { 'Content-Type': 'application/json' };
  const setups = await Promise.all(['firstadmin', 'otheradmin'].map((username) =>
    fetch(api + '/auth/setup', { method: 'POST', headers: json, body: JSON.stringify({ username, password: 'Postgres2049pass' }) })));
  assert.deepEqual(setups.map((r) => r.status).sort(), [200, 400]);
  assert.equal(await db.user.count(), 1);
  ok('two simultaneous first-run setups create exactly one admin');

  const cookie = setups.find((r) => r.status === 200).headers.get('set-cookie').split(';')[0];
  const call = (method, path, body, headers = {}) => fetch(api + path, { method, headers: { ...json, cookie, ...headers }, body: body && JSON.stringify(body) });
  const make = async (name, stock) => (await call('POST', '/products', { name, price: 100000, stock, category: 'Symbols', material: 'Gold', gallery: ['https://example.com/a.png', 'https://example.com/b.png'] })).json();
  const stockOf = async (id) => (await db.product.findUnique({ where: { id } })).stock;
  const order = (lines, headers) => call('POST', '/orders', { customer: cust, lines }, headers);
  const charm = (p, quantity = 1) => ({ type: 'charm', productId: p.id, quantity });

  const A = await make('Pg A', 50);
  const B = await make('Pg B', 50);
  assert.deepEqual(A.gallery, ['https://example.com/a.png', 'https://example.com/b.png']);
  ok('product gallery round-trips in order');

  // simultaneous retries of one submission
  const retries = await Promise.all(Array.from({ length: 8 }, () => order([charm(A)], { 'Idempotency-Key': 'same-key-abcdefgh' })));
  assert.deepEqual(retries.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 200, 200, 201]);
  assert.equal(new Set(await Promise.all(retries.map(async (r) => (await r.json()).code))).size, 1);
  assert.equal(await stockOf(A.id), 49);
  ok('8 simultaneous submissions with one idempotency key create one order');

  // carts listing the same products in opposite order must not deadlock
  const crossed = await Promise.all(Array.from({ length: 20 }, (_, i) => order(i % 2 ? [charm(A), charm(B)] : [charm(B), charm(A)])));
  assert.deepEqual([...new Set(crossed.map((r) => r.status))], [201]);
  assert.equal(await stockOf(A.id), 29);
  assert.equal(await stockOf(B.id), 30);
  ok('20 crossed-order concurrent checkouts all succeed with exact stock (no deadlock)');

  // concurrent cancel restores once
  const placed = await (await order([charm(A, 5)])).json();
  const row = await db.order.findUnique({ where: { code: placed.code } });
  const cancels = await Promise.all(Array.from({ length: 6 }, () => call('PATCH', `/orders/${row.id}`, { status: 'cancelled' })));
  assert.deepEqual([...new Set(cancels.map((r) => r.status))], [200]);
  assert.equal(await stockOf(A.id), 29);
  assert.equal(await db.stockMovement.count({ where: { orderId: row.id, reason: 'cancel' } }), 1);
  ok('6 simultaneous cancels restore stock exactly once');

  // ledger equals stock
  const sum = await db.stockMovement.aggregate({ where: { productId: A.id }, _sum: { delta: true } });
  assert.equal(sum._sum.delta, await stockOf(A.id));
  ok('stock movement ledger adds up to current stock');

  // payment is separate from fulfilment
  const second = await (await order([charm(B)])).json();
  const id = (await db.order.findUnique({ where: { code: second.code } })).id;
  let r = await (await call('PATCH', `/orders/${id}`, { fulfillmentStatus: 'assembling' })).json();
  assert.deepEqual([r.status, r.fulfillmentStatus, r.paymentStatus], ['pending', 'assembling', 'unpaid']);
  r = await (await call('PATCH', `/orders/${id}`, { fulfillmentStatus: 'shipped', trackingNumber: 'LA-1' })).json();
  assert.deepEqual([r.status, r.paymentStatus, r.trackingNumber], ['shipped', 'unpaid', 'LA-1']);
  r = await (await call('PATCH', `/orders/${id}`, { paymentStatus: 'paid' })).json();
  assert.deepEqual([r.status, r.fulfillmentStatus, r.paymentStatus], ['shipped', 'shipped', 'paid']);
  assert.ok((await db.payment.findUnique({ where: { orderId: id } })).confirmedBy);
  assert.equal((await call('PATCH', `/orders/${id}`, { fulfillmentStatus: 'pending' })).status, 409);
  ok('fulfilment and payment status are tracked separately; shipping never marks an order paid');

  // bracelet base stock
  assert.equal((await call('PUT', '/bracelet-bases/gold', { stock: 1 })).status, 200);
  const bracelet = (finishId) => ({ type: 'custom-bracelet', quantity: 1, bracelet: { finishId, finishLabel: finishId, linkCount: 18, links: [{ position: 3, productId: B.id }, { position: 1, productId: B.id }] } });
  const before = await stockOf(B.id);
  const br = await (await order([bracelet('gold')])).json();
  assert.equal((await db.braceletBase.findUnique({ where: { finishId: 'gold' } })).stock, 0);
  assert.equal((await order([bracelet('gold')])).status, 409);
  assert.equal(await stockOf(B.id), before - 2);
  assert.equal((await order([bracelet('silver')])).status, 201);
  assert.equal((await order([bracelet('nope')])).status, 400);
  const brId = (await db.order.findUnique({ where: { code: br.code } })).id;
  await call('PATCH', `/orders/${brId}`, { status: 'cancelled' });
  assert.equal((await db.braceletBase.findUnique({ where: { finishId: 'gold' } })).stock, 1);
  const stored = await db.customBracelet.findFirst({ where: { orderItem: { orderId: brId } }, include: { items: { orderBy: { position: 'asc' } } } });
  assert.deepEqual(stored.items.map((i) => [i.position, Number(i.unitPrice)]), [[1, 100000], [3, 100000]]);
  ok('tracked base stock is deducted, enforced and restored; charm positions and historical prices stored');

  // history survives product deletion and price changes
  await call('DELETE', `/products/${A.id}`);
  const all = (await (await call('GET', '/db')).json()).orders;
  assert.equal(all.find((o) => o.code === placed.code).lines[0].name, 'Pg A');
  ok('order history keeps names and prices after the product is deleted');

  assert.equal(await db.customer.count({ where: { email: 'pg.test@example.com' } }), 1);
  ok('repeat guest orders share one customer record (case-insensitive email)');

  // database-level guarantees, bypassing the API
  await assert.rejects(db.$executeRawUnsafe(`UPDATE products SET stock = -1 WHERE id = '${B.id}'`), /products_stock_check/);
  await assert.rejects(db.$executeRawUnsafe(`UPDATE orders SET status = 'pending' WHERE id = '${brId}'`), /invalid order status transition/);
  await assert.rejects(db.$executeRawUnsafe(`UPDATE payments SET status = 'paid', paid_at = NULL WHERE order_id = '${brId}'`), /payments_paid_at_check/);
  ok('PostgreSQL itself rejects negative stock, reviving a cancelled order, and "paid" without a timestamp');

  // export → import round trip, and a bad file changes nothing
  const dump = await (await call('GET', '/export')).json();
  const big = { ...dump, products: [...dump.products, { ...dump.products[0], id: 'bad', slug: 'bad', price: -1 }] };
  const counts = async () => [await db.product.count(), await db.order.count(), await db.orderItem.count(), await db.customer.count()];
  const was = await counts();
  assert.equal((await call('POST', '/import', big)).status, 400);
  assert.deepEqual(await counts(), was);
  ok('invalid import is rejected atomically');
  assert.equal((await call('POST', '/import', dump)).status, 200);
  assert.deepEqual(await counts(), was);
  const again = await (await call('GET', '/export')).json();
  const strip = (d) => d.orders.map((o) => [o.code, o.status, o.paymentStatus, o.total, o.stockDeducted, o.stockRestored, o.trackingNumber]).sort();
  assert.deepEqual(strip(again), strip(dump));
  assert.equal((await order([charm(B)])).status, 201);
  ok('export → import preserves statuses, stock flags and order codes keep advancing');

  // uploads
  const upload = (bytes) => fetch(api + '/uploads', { method: 'POST', headers: { cookie, 'Content-Type': 'image/png' }, body: bytes });
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32, 1)]);
  const up = await upload(png);
  assert.equal(up.status, 201);
  const got = await fetch(base + (await up.json()).url);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), png);
  assert.equal((await upload(Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await fetch(api + '/uploads', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: png })).status, 401);
  ok('image upload is admin-only, stored in PostgreSQL, and rejects non-images');

  assert.ok(await db.auditLog.count() > 0);
  ok('admin changes are written to the audit log');

  // session cookie value is never stored
  const token = cookie.split('=')[1];
  assert.equal(await db.session.count({ where: { tokenHash: token } }), 0);
  ok('only a hash of the session token is stored');

  // login lockout holds under a parallel burst
  const burst = await Promise.all(Array.from({ length: 12 }, () => fetch(api + '/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ username: 'x', password: 'y' }) })));
  assert.equal(burst.filter((x) => x.status === 401).length, 5);
  assert.equal(burst.filter((x) => x.status === 429).length, 7);
  ok('12 parallel bad logins: 5 checked, 7 locked out');

  await db.$disconnect();
}, false, { ORDER_RATE_LIMIT: '1000' });

console.log(`\npostgres: ${passed} checks passed`);
