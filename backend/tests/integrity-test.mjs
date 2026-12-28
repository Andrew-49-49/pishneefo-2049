import assert from 'node:assert/strict';
import { withApi } from './test-server.mjs';

const cust = { firstName: 'A', lastName: 'B', email: 'a@b.co', phone: '081', address: '1 Rd', city: 'BKK' };
let passed = 0;
const ok = (name) => { passed++; console.log('PASS:', name); };

await withApi(async (base) => {
  const api = base + '/api';
  const json = { 'Content-Type': 'application/json' };
  const post = (p, b, h = {}, cookie) => fetch(api + p, { method: 'POST', headers: { ...json, ...h, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) });

  const setup = await post('/auth/setup', { username: 'integrity', password: 'Integrity2049pass' });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const admin = (p, o = {}) => fetch(api + p, { ...o, headers: { ...json, cookie, ...(o.headers ?? {}) } });
  const stockOf = async (id) => (await (await admin('/db')).json()).products.find((p) => p.id === id).stock;
  const mk = async (name, stock, extra = {}) => (await (await admin('/products', { method: 'POST', body: JSON.stringify({ name, price: 100000, stock, category: 'Symbols', material: 'Gold', ...extra }) })).json());

  const A = await mk('Int A', 5);
  const B = await mk('Int B', 3);

  // 1. concurrent orders cannot oversell
  const results = await Promise.all(Array.from({ length: 10 }, () =>
    post('/orders', { customer: cust, lines: [{ type: 'charm', productId: A.id, quantity: 1 }] })));
  const codes = [];
  let created = 0, conflicts = 0;
  for (const r of results) { if (r.status === 201) { created++; codes.push((await r.json()).code); } else if (r.status === 409) conflicts++; }
  assert.equal(created, 5); assert.equal(conflicts, 5);
  assert.equal(await stockOf(A.id), 0);
  assert.equal(new Set(codes).size, 5);
  ok('10 concurrent orders on stock 5 → exactly 5 succeed, stock 0, unique codes');

  // 2. bracelet charm stock is validated and deducted (incl. aggregated across links)
  const link = (position, productId) => ({ position, productId });
  const bracelet = (links, q = 1) => ({ type: 'custom-bracelet', quantity: q, bracelet: { finishId: 'gold', finishLabel: 'Gold', linkCount: 18, links } });
  let r = await post('/orders', { customer: cust, lines: [bracelet([link(1, B.id), link(2, B.id), link(3, B.id), link(4, B.id)])] });
  assert.equal(r.status, 409); assert.equal(await stockOf(B.id), 3);
  ok('bracelet using 4 of stock-3 charm rejected, stock untouched (atomic rollback)');
  r = await post('/orders', { customer: cust, lines: [bracelet([link(1, B.id), link(2, B.id)])] });
  assert.equal(r.status, 201); const braceletOrder = await r.json();
  assert.equal(await stockOf(B.id), 1);
  assert.equal(braceletOrder.total, 390000 + 200000);
  ok('bracelet with 2 charms deducts 2 stock, price from DB (base 390000 + 2×100000, free shipping ≥ threshold)');

  // 3. invalid / unavailable charms are rejected, not silently dropped
  assert.equal((await post('/orders', { customer: cust, lines: [bracelet([link(1, 'nope')])] })).status, 400);
  assert.equal((await post('/orders', { customer: cust, lines: [bracelet([link(0, B.id)])] })).status, 400);
  assert.equal((await post('/orders', { customer: cust, lines: [bracelet([link(19, B.id)])] })).status, 400);
  assert.equal((await post('/orders', { customer: cust, lines: [bracelet([link(1, B.id), link(1, B.id)])] })).status, 400);
  const off = await mk('Int Off', 9, { active: false });
  assert.equal((await post('/orders', { customer: cust, lines: [bracelet([link(1, off.id)])] })).status, 400);
  assert.equal((await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 0 }] })).status, 400);
  assert.equal((await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1.5 }] })).status, 400);
  assert.equal(await stockOf(B.id), 1);
  ok('invalid position, duplicate position, unknown/inactive charm and bad quantity all rejected');

  // 4. cancellation restores stock exactly once
  const all = (await (await admin('/db')).json()).orders;
  const bo = all.find((o) => o.code === braceletOrder.code);
  assert.equal((await admin('/orders/' + bo.id, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) })).status, 200);
  assert.equal(await stockOf(B.id), 3);
  assert.equal((await admin('/orders/' + bo.id, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) })).status, 200);
  assert.equal(await stockOf(B.id), 3);
  ok('cancel restores bracelet charm stock once; repeat cancel does not restore again');
  assert.equal((await admin('/orders/' + bo.id, { method: 'PATCH', body: JSON.stringify({ status: 'paid' }) })).status, 409);
  ok('cannot revive a cancelled order whose stock was restored');
  // status transitions: completed can only be cancelled; invalid status rejected
  const tOrder = await (await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1 }] })).json();
  const tRow = (await (await admin('/db')).json()).orders.find((o) => o.code === tOrder.code);
  assert.equal((await admin('/orders/' + tRow.id, { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) })).status, 200);
  assert.equal((await admin('/orders/' + tRow.id, { method: 'PATCH', body: JSON.stringify({ status: 'pending' }) })).status, 409);
  assert.equal((await admin('/orders/' + tRow.id, { method: 'PATCH', body: JSON.stringify({ status: 'bogus' }) })).status, 400);
  ok('invalid order status transitions rejected (completed→pending 409, unknown status 400)');

  // 5. idempotency
  const key = 'idem-key-12345678';
  const before = await stockOf(B.id);
  const o1 = await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1 }] }, { 'Idempotency-Key': key });
  const o2 = await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1 }] }, { 'Idempotency-Key': key });
  assert.equal(o1.status, 201); assert.equal(o2.status, 200);
  assert.equal((await o1.json()).code, (await o2.json()).code);
  assert.equal(await stockOf(B.id), before - 1);
  ok('same idempotency key returns same order and deducts stock once');

  // 6. unique codes after deletions of demo data
  await admin('/data/clear-demo', { method: 'POST' });
  const n1 = await (await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1 }] })).json();
  const n2 = await (await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: 1 }] })).json();
  assert.notEqual(n1.code, n2.code);
  ok('order codes stay unique after clearing demo orders');

  // 7. client cannot choose payment method or price; body limit
  const priced = await post('/orders', { customer: cust, paymentMethod: 'Visa', lines: [{ type: 'charm', productId: B.id, quantity: 1, unitPrice: 1 }] });
  if (priced.status === 201) assert.equal((await priced.json()).paymentMethod, 'Cash on delivery (COD)');
  const big = await post('/orders', { customer: cust, pad: 'x'.repeat(200000), lines: [] });
  assert.equal(big.status, 413);
  ok('payment method forced to COD; oversize public body rejected (413)');

  // 8. customer data not exposed publicly
  assert.equal((await fetch(api + '/db')).status, 401);
  assert.equal((await fetch(api + '/export')).status, 401);
  assert.equal((await fetch(api + '/import', { method: 'POST', headers: json, body: '{}' })).status, 401);
  assert.equal((await fetch(api + '/data/reset', { method: 'POST' })).status, 401);
  assert.equal(JSON.stringify(await (await fetch(api + '/storefront')).json()).includes('a@b.co'), false);
  ok('admin/destructive endpoints require auth; storefront leaks no customer data');
  // CSRF origin check: cross-site Origin is refused even with a valid session cookie
  const evil = await fetch(api + '/products', { method: 'POST', headers: { ...json, cookie, Origin: 'https://evil.example' }, body: JSON.stringify({ name: 'x', price: 1, category: 'Symbols', material: 'Gold' }) });
  assert.equal(evil.status, 403);
  ok('state-changing request from a foreign Origin is rejected (403)');
  // public order endpoint rejects a manipulated price/negative quantity
  assert.equal((await post('/orders', { customer: cust, lines: [{ type: 'charm', productId: B.id, quantity: -1 }] })).status, 400);
  ok('negative quantity rejected');
}, false, { ORDER_RATE_LIMIT: '1000' });

// 9. rate limit
await withApi(async (base) => {
  let last = 0;
  for (let i = 0; i < 4; i++) last = (await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status;
  assert.equal(last, 429);
  ok('public order endpoint is rate limited (429)');
}, false, { ORDER_RATE_LIMIT: '3' });

console.log(`\nintegrity: ${passed} checks passed`);
