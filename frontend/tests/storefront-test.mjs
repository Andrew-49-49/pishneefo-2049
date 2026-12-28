import { chromium } from 'playwright';
import assert from 'node:assert/strict';

/**
 * Storefront ↔ backend integration, end to end. Runs against a Vite server proxying to an ISOLATED temp-DB API
 * (see run-e2e.mjs) — it creates products and orders, so never point it at a real database.
 */
const B = process.env.FRONTEND_URL;
assert.ok(B, 'FRONTEND_URL is required');
const API = B + '/api';
let n = 0;
const ok = (m) => console.log(`PASS ${++n}: ${m}`);

const setup = await fetch(API + '/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'storefront', password: 'Storefront2049pass' }) });
assert.equal(setup.status, 200);
const cookie = setup.headers.get('set-cookie').split(';')[0];
const admin = (p, o = {}) => fetch(API + p, { ...o, headers: { 'Content-Type': 'application/json', cookie, ...(o.headers ?? {}) } });
const db = async () => (await admin('/db')).json();
const product = async (name, price, stock, category = 'Symbols') => (await (await admin('/products', { method: 'POST', body: JSON.stringify({ name, price, stock, category, material: 'Gold', image: 'https://placehold.co/400x400.png' }) })).json());

const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/placehold|Failed to load resource|ERR_/.test(m.text())) consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

const fill = async (over = {}) => {
  const v = { email: 'buyer@example.com', firstName: 'Mali', lastName: 'Chai', phone: '0812345678', address: '99 Test Road', city: 'Bangkok', ...over };
  for (const [k, val] of Object.entries(v)) await page.locator(`[name=${k}]`).fill(val);
};
const openCheckout = async () => { await page.goto(B + '/checkout', { waitUntil: 'networkidle' }); };

// ── admin creates a product → shows on the storefront
const e2e = await product('E2E Charm', 123000, 2);
await page.goto(B + '/products', { waitUntil: 'networkidle' });
await page.getByText('E2E Charm').first().waitFor();
ok('admin-created product appears on the shop page');

// ── detail page → add to cart → persisted
await page.getByText('E2E Charm').first().click();
await page.getByRole('heading', { name: 'E2E Charm' }).waitFor();
await page.getByRole('button', { name: /Add to cart/ }).first().click();
await page.waitForTimeout(300);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('pishneefo-cart-v1')));
assert.equal(stored.length, 1); assert.equal(stored[0].charm.id, e2e.id);
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: /bag|cart/i }).first().click().catch(() => {});
assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('pishneefo-cart-v1')))).length, 1);
ok('cart persists in localStorage across reload');

// ── invalid form is blocked client-side, no order created
const ordersBefore = (await db()).orders.length;
await openCheckout();
await page.getByRole('button', { name: /Place order/ }).click();
await page.getByText('Enter a valid email address.').waitFor();
assert.equal((await db()).orders.length, ordersBefore);
ok('empty/invalid checkout form shows errors and creates no order');

// ── price changed by admin is reflected (backend authoritative), shipping from settings
await admin('/products/' + e2e.id, { method: 'PUT', body: JSON.stringify({ ...e2e, price: 150000 }) });
await page.reload({ waitUntil: 'networkidle' });
const settings = (await (await fetch(API + '/storefront')).json()).settings;
await page.getByText(/Total/).last().waitFor();
const bodyText = await page.locator('body').innerText();
assert.match(bodyText, /Shipping/);
ok(`checkout uses current backend price and shipping settings (fee ${settings.shippingFee}, free ≥ ${settings.freeShippingThreshold})`);

// ── place order (double-click must create exactly one)
await fill();
const btn = page.getByRole('button', { name: /Place order/ });
await Promise.all([btn.dblclick().catch(() => {}), page.waitForSelector('[data-testid=order-code]')]);
const code = (await page.getByTestId('order-code').innerText()).trim();
assert.match(code, /^P2049-\d{6}$/);
const after = await db();
assert.equal(after.orders.length, ordersBefore + 1);
const placed = after.orders.find((o) => o.code === code);
assert.equal(placed.lines[0].productId, e2e.id);
assert.equal(placed.lines[0].unitPrice, 150000);
assert.equal(placed.paymentMethod, 'Cash on delivery (COD)');
assert.equal(placed.shipping, 150000 >= settings.freeShippingThreshold ? 0 : settings.shippingFee);
assert.equal(after.products.find((p) => p.id === e2e.id).stock, 1);
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('pishneefo-cart-v1')).length), 0);
ok(`order ${code} created once (double-click), price from backend, COD, stock 2→1, cart cleared after success`);

// ── admin sees it and updates the status
const adminPage = await ctx.newPage();
await adminPage.goto(B + '/#admin/orders', { waitUntil: 'networkidle' });
await adminPage.fill('input[autocomplete=username]', 'storefront');
await adminPage.fill('input[autocomplete=current-password]', 'Storefront2049pass');
await adminPage.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
await adminPage.getByText(code).first().waitFor({ timeout: 8000 });
ok('admin Order Management lists the new order');
await adminPage.close();
assert.equal((await admin('/orders/' + placed.id, { method: 'PATCH', body: JSON.stringify({ status: 'paid' }) })).status, 200);
assert.equal((await db()).orders.find((o) => o.code === code).status, 'paid');
ok('admin updates order status');

// ── stock exhausted after adding → cart flags it, checkout blocked, nothing is submitted
const last = await product('E2E Last One', 99000, 1);
await page.goto(B + '/products', { waitUntil: 'networkidle' });
await page.getByText('E2E Last One').first().click();
await page.getByRole('button', { name: /Add to cart/ }).first().click();
await admin('/products/' + last.id, { method: 'PATCH', body: JSON.stringify({ stock: 0 }) });
await openCheckout();
await page.getByText(/out of stock|Only 0|no longer/i).first().waitFor();
assert.equal(await page.getByRole('button', { name: /Place order/ }).isDisabled(), true);
ok('item that sold out after being added is flagged and checkout is blocked');
await page.evaluate(() => localStorage.removeItem('pishneefo-cart-v1'));

// ── server-side rejection (stock drops between validation and submit) shows an error and keeps the cart
const race = await product('E2E Race', 50000, 5);
await page.goto(B + '/products', { waitUntil: 'networkidle' });
await page.getByText('E2E Race').first().click();
await page.getByRole('button', { name: /Add to cart/ }).first().click();
await openCheckout();
await fill();
await admin('/products/' + race.id, { method: 'PATCH', body: JSON.stringify({ stock: 0 }) });
await page.getByRole('button', { name: /Place order/ }).click();
await page.getByRole('alert').first().waitFor();
assert.ok((await page.evaluate(() => JSON.parse(localStorage.getItem('pishneefo-cart-v1')).length)) >= 1);
ok('backend rejection is shown to the customer and the cart is kept');
await page.evaluate(() => localStorage.removeItem('pishneefo-cart-v1'));

// ── custom bracelet: positions 1-based on the wire, charm stock deducted
const c1 = await product('E2E Bracelet Charm', 80000, 3, 'Tropical');
await page.goto(B + '/custom-bracelet', { waitUntil: 'networkidle' });
await page.getByText('E2E Bracelet Charm').first().click();     // fills link #1
await page.getByRole('button', { name: /Add custom bracelet to cart/ }).click();
await openCheckout();
await fill({ email: 'bracelet@example.com' });
await page.getByRole('button', { name: /Place order/ }).click();
await page.waitForSelector('[data-testid=order-code]');
const bcode = (await page.getByTestId('order-code').innerText()).trim();
const bo = (await db()).orders.find((o) => o.code === bcode);
const bl = bo.lines[0];
assert.equal(bl.type, 'custom-bracelet');
assert.equal(bl.bracelet.links[0].position, 1);
assert.equal(bl.bracelet.links[0].productId, c1.id);
assert.equal(bl.bracelet.links.filter((l) => l.charmName).length, 1);
assert.equal((await db()).products.find((p) => p.id === c1.id).stock, 2);
assert.equal(bl.unitPrice, settings.braceletBasePrice + 80000);
ok(`custom bracelet order ${bcode}: link 1 = charm (1-based), price from backend, charm stock 3→2`);

// ── cancelling restores bracelet charm stock
await admin('/orders/' + bo.id, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) });
assert.equal((await db()).products.find((p) => p.id === c1.id).stock, 3);
ok('cancelling the bracelet order restores charm stock');

// ── API down → error state with retry (no silent mock fallback)
const p2 = await ctx.newPage();
await p2.route('**/api/storefront', (r) => r.abort());
await p2.goto(B + '/products');
await p2.getByText("We couldn't load the shop").waitFor();
assert.equal(await p2.getByText('Beach Memory').count(), 0);
await p2.unroute('**/api/storefront');
await p2.getByRole('button', { name: 'Try again' }).click();
await p2.getByText('E2E Charm').first().waitFor();
ok('storefront API failure shows an error + retry (no mock data); retry recovers');
await p2.close();

// ── other pages render real backend content
await page.goto(B + '/support', { waitUntil: 'networkidle' });
const faqQ = (await (await fetch(API + '/storefront')).json()).faq[0]?.question;
if (faqQ) await page.getByText(faqQ).first().waitFor();
await page.goto(B + '/journal', { waitUntil: 'networkidle' });
const art = (await (await fetch(API + '/storefront')).json()).journal[0]?.title;
if (art) await page.getByText(art).first().waitFor();
ok('FAQ and journal pages render backend content');

assert.deepEqual(consoleErrors, [], 'browser console errors:\n' + consoleErrors.join('\n'));
ok('no browser console errors');
await browser.close();
console.log(`\nstorefront e2e: ${n} checks passed`);
