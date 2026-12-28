import { chromium } from 'playwright';
import assert from 'node:assert/strict';

/** Admin Studio (/admin) against the real API. Runs against an ISOLATED test schema (see run-e2e.mjs). */
const B = process.env.FRONTEND_URL;
assert.ok(B, 'FRONTEND_URL is required');
const API = B + '/api';
let n = 0;
const ok = (m) => console.log(`PASS ${++n}: ${m}`);
const json = { 'Content-Type': 'application/json' };

const setup = await fetch(API + '/auth/setup', { method: 'POST', headers: json, body: JSON.stringify({ username: 'studio', password: 'Studio2049pass' }) });
assert.equal(setup.status, 200);
const cookie = setup.headers.get('set-cookie').split(';')[0];
const db = async () => (await fetch(API + '/db', { headers: { cookie } })).json();

const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const consoleErrors = [];
const failed = [];
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) failed.push(`${r.status()} ${r.url().replace(B, '')}`); });
page.on('dialog', (d) => d.accept());

await page.goto(B + '/admin', { waitUntil: 'networkidle' });
await page.waitForURL('**/admin/login');
await page.fill('#admin-email', 'admin@pishneefo.com');
await page.fill('#admin-password', 'pishneefo2049');
await page.locator('form button[type=submit]').click();
await page.getByRole('alert').waitFor();
ok('signed-out visitors are sent to login and the old demo credentials no longer work');

await page.fill('#admin-email', 'studio');
await page.fill('#admin-password', 'Studio2049pass');
await page.locator('form button[type=submit]').click();
const newest = (await db()).orders[0];
await page.getByText(`#${newest.code}`).waitFor();
ok('real sign-in shows orders from the database');

await page.getByRole('button', { name: '+ Add Product' }).click();
await page.fill('#pf-name', 'Studio Charm');
await page.fill('#pf-sku', 'ST-001');
await page.fill('#pf-price', '210000');
await page.fill('#pf-stock', '4');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
await page.locator('input[type=file]').setInputFiles({ name: 'charm.png', mimeType: 'image/png', buffer: png });
await page.getByAltText('Selected upload').waitFor();
await page.getByRole('button', { name: 'Save Product' }).click();
await page.getByText('Added "Studio Charm"').waitFor();
let p = (await db()).products.find((x) => x.name === 'Studio Charm');
assert.equal(p.price, 210000);
assert.equal(p.stock, 4);
assert.match(p.image, /^\/api\/media\//);
ok('new product with an uploaded photo is stored in the database');

const row = page.locator('tbody tr', { hasText: 'Studio Charm' });
await row.getByRole('button', { name: 'Increase stock' }).click();
await row.getByText('5', { exact: true }).waitFor();
assert.equal((await db()).products.find((x) => x.id === p.id).stock, 5);
await row.getByRole('button', { name: 'Edit' }).click();
await page.fill('#pf-price', '230000');
await page.getByRole('button', { name: 'Save Product' }).click();
await page.getByText('Updated "Studio Charm"').waitFor();
p = (await db()).products.find((x) => x.id === p.id);
assert.equal(p.price, 230000);
ok('stock and price edits persist');

const shop = await browser.newPage();
await shop.goto(B + '/products', { waitUntil: 'networkidle' });
await shop.getByText('Studio Charm').first().waitFor();
await shop.close();
ok('the product is visible on the storefront');

const placed = await (await fetch(API + '/orders', { method: 'POST', headers: json, body: JSON.stringify({
  customer: { firstName: 'Noy', lastName: 'Studio', email: 'noy@example.com', phone: '0201234567', address: '1 Road', city: 'Vientiane' },
  lines: [{ type: 'charm', productId: p.id, quantity: 2 }],
}) })).json();
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: `#${placed.code}` }).click();
await page.locator('#od-status').selectOption('Assembling');
await page.fill('#od-tracking', 'LA-2049');
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText(`Updated #${placed.code}`).waitFor();
await page.getByRole('button', { name: 'Mark paid' }).click();
await page.getByText('Paid', { exact: true }).waitFor();
let o = (await db()).orders.find((x) => x.code === placed.code);
assert.deepEqual([o.fulfillmentStatus, o.paymentStatus, o.trackingNumber], ['assembling', 'paid', 'LA-2049']);
ok('fulfilment status, tracking number and payment are saved');

await page.locator('#od-status').selectOption('Cancelled');
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.locator('td span', { hasText: 'Cancelled' }).first().waitFor();
await page.waitForTimeout(500);
assert.equal((await db()).products.find((x) => x.id === p.id).stock, 5);
ok('cancelling from the Studio restores stock');

await page.route('**/api/db', (r) => r.abort());
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('alert').waitFor();
assert.equal(await page.locator('tbody tr').count(), 0);
await page.unroute('**/api/db');
await page.getByRole('button', { name: 'Retry' }).click();
await page.getByText(`#${placed.code}`).waitFor();
ok('API failure shows an error with retry and no placeholder data');

assert.deepEqual(failed, ['401 /api/auth/login'], 'unexpected API errors: ' + failed.join(', '));
assert.deepEqual(consoleErrors, [], 'browser console errors:\n' + consoleErrors.join('\n'));
ok('no unexpected network or console errors');
await browser.close();
console.log(`\nstudio e2e: ${n} checks passed`);
