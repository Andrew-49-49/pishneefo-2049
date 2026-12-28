import { withApi } from './test-server.mjs';

/** Small, honest load probe on an ISOLATED temp DB. Reports measured latency; it is not a capacity guarantee. */
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const timed = async (fn) => { const t = performance.now(); const r = await fn(); return [performance.now() - t, r]; };

await withApi(async (base) => {
  const api = base + '/api';
  const json = { 'Content-Type': 'application/json' };
  const setup = await fetch(api + '/auth/setup', { method: 'POST', headers: json, body: JSON.stringify({ username: 'loadtest', password: 'Loadtest2049pass' }) });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const ids = [];
  for (let i = 0; i < 40; i++) {
    const p = await (await fetch(api + '/products', { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify({ name: 'Load ' + i, price: 100000, stock: 1000, category: 'Symbols', material: 'Gold' }) })).json();
    ids.push(p.id);
  }
  const cust = { firstName: 'L', lastName: 'T', email: 'l@t.co', phone: '0812345', address: '1 Road', city: 'BKK' };

  for (const conc of [50, 200]) {
    const lat = [];
    const t0 = performance.now();
    const res = await Promise.all(Array.from({ length: conc }, async () => { const [ms, r] = await timed(() => fetch(api + '/storefront')); lat.push(ms); return r.status; }));
    const dur = performance.now() - t0;
    const size = (await (await fetch(api + '/storefront')).text()).length;
    console.log(`GET /storefront  x${conc} concurrent: ok=${res.filter((s) => s === 200).length}/${conc} p50=${pct(lat, .5).toFixed(0)}ms p95=${pct(lat, .95).toFixed(0)}ms total=${dur.toFixed(0)}ms payload=${(size / 1024).toFixed(1)}KB (${ids.length + 12} products)`);
  }

  for (const conc of [20, 100]) {
    const lat = [];
    const t0 = performance.now();
    const res = await Promise.all(Array.from({ length: conc }, async (_, i) => {
      const [ms, r] = await timed(() => fetch(api + '/orders', { method: 'POST', headers: json, body: JSON.stringify({ customer: cust, lines: [{ type: 'charm', productId: ids[i % ids.length], quantity: 1 }] }) }));
      lat.push(ms); return r.status;
    }));
    const dur = performance.now() - t0;
    console.log(`POST /orders     x${conc} concurrent: 201=${res.filter((s) => s === 201).length} other=${res.filter((s) => s !== 201).join(',') || '-'} p50=${pct(lat, .5).toFixed(0)}ms p95=${pct(lat, .95).toFixed(0)}ms total=${dur.toFixed(0)}ms`);
  }
  const db = await (await fetch(api + '/db', { headers: { cookie } })).json();
  const sold = ids.length * 1000 - db.products.filter((p) => ids.includes(p.id)).reduce((s, p) => s + p.stock, 0);
  console.log(`stock consistency: units deducted=${sold}, load orders=${db.orders.filter((o) => o.customer.email === 'l@t.co').length} (expected equal)`);
}, false, { ORDER_RATE_LIMIT: '100000' });
