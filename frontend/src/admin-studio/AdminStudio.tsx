import React, { useCallback, useRef, useState } from 'react';
import { api, ProductInput } from '../admin/api';
import type { CategoryType, MaterialType } from '../types';
import { useStudioData } from './useStudioData';
import { StorefrontProvider } from '../context/StorefrontContext';
import { CurrencyProvider, useCurrency } from '../context/CurrencyContext';
import { OrdersView } from './OrdersView';
import { ProductsView } from './ProductsView';
import { Emblem, labelCls } from './ui';
import { signOut } from './AdminGate';
import { useLanguage } from '../context/LanguageContext';

type SectionId = 'orders' | 'products';
/** Add a section here (plus its view below) to extend the workspace nav. */
const SECTIONS: { id: SectionId; nav: string; eyebrow: string; title: string }[] = [
  { id: 'orders', nav: 'Orders', eyebrow: '01 / Order Fulfillment', title: 'Customer Orders' },
  { id: 'products', nav: 'Products', eyebrow: '02 / Catalog Management', title: 'Italian Charms Inventory' },
];

const Studio: React.FC = () => {
  const { currency, setCurrency, formatPrice, options: CURRENCY_OPTIONS } = useCurrency();
  const { t } = useLanguage();

  const [section, setSection] = useState<SectionId>('orders');
  const [menuOpen, setMenuOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const timer = useRef<number | undefined>(undefined);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(''), 2800);
  }, []);
  const { loaded, error, reload, run, rawProducts, products, orders } = useStudioData(toast);
  const current = SECTIONS.find((s) => s.id === section)!;
  const pending = orders.filter((o) => o.status === 'Pending').length;
  const badge: Record<SectionId, number> = { orders: pending, products: products.length };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-paper text-cobalt font-sans overflow-x-hidden selection:bg-skybrand/60">
      <aside className="w-full lg:w-60 bg-paper border-b lg:border-b-0 lg:border-r border-hairline shrink-0 flex flex-col justify-between">
        <div>
          <div className="px-5 h-16 lg:h-20 border-b border-hairline flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Emblem />
              <div className="leading-none"><span className="block font-serif text-xl">Pishneefo 2049</span><span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-inkmuted mt-0.5">Admin Studio</span></div>
            </div>
            <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className="lg:hidden border border-hairline px-2.5 py-1.5 font-mono text-[11px] uppercase">Menu</button>
          </div>
          <nav className={`${menuOpen ? 'block' : 'hidden'} lg:block p-4 space-y-1`} aria-label="Admin navigation">
            <span className={`${labelCls} px-3 pt-2 pb-2 tracking-[0.16em]`}>Workspace</span>
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" onClick={() => { setSection(s.id); setMenuOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-left text-xs font-medium border-l-2 transition-colors ${section === s.id ? 'border-sunbrand bg-stonewarm/80 text-cobalt' : 'border-transparent text-inkmuted hover:text-cobalt hover:bg-stonewarm/40'}`}>
                <span>{s.nav}</span>
                <span className={`font-mono text-[10px] ${section === s.id && s.id === 'orders' ? 'bg-cobalt text-paper px-1.5 py-0.5' : 'text-inkmuted'}`}>{badge[s.id]}</span>
              </button>
            ))}
          </nav>
        </div>
        <div className={`${menuOpen ? 'block' : 'hidden'} lg:block p-5 border-t border-hairline space-y-4`}>
          <div>
            <label htmlFor="admin-currency" className={`${labelCls} mb-1.5`}>Display Currency</label>
            <select id="admin-currency" value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)} className="w-full bg-paper border border-hairline hover:border-cobalt px-2.5 py-1.5 font-mono text-xs focus:outline-none focus:border-cobalt">
              {CURRENCY_OPTIONS.filter((c) => ['THB', 'USD', 'LAK', 'VND'].includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>)}
            </select>
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-inkmuted">
            <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 bg-emerald-600 inline-block" />Store Live</span><span>v1.0</span>
          </div>
          <button type="button" onClick={() => void signOut()} className="w-full border border-hairline hover:border-cobalt hover:bg-sunbrand/40 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-cobalt transition-colors">{t('adminLogin.signOut')}</button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 lg:h-20 px-4 sm:px-8 border-b border-hairline bg-paper flex items-center justify-between gap-4 sticky top-0 z-30">
          <div><span className={`${labelCls} tracking-[0.16em]`}>{current.eyebrow}</span><h1 className="font-serif text-3xl sm:text-4xl leading-none mt-0.5">{current.title}</h1></div>
          <button type="button" onClick={() => { setSection('products'); setEditingId(null); setFormOpen(true); }} className="bg-cobalt hover:bg-cobalt-deep text-paper px-4 sm:px-5 py-2.5 text-[11px] font-mono uppercase tracking-[0.14em] transition-colors">+ Add Product</button>
        </header>

        {error && (
          <div role="alert" className="px-4 sm:px-8 py-4 border-b border-hairline text-xs text-red-800 flex items-center justify-between gap-4">
            <span>{error}</span>
            <button type="button" onClick={() => void reload()} className="border border-hairline hover:border-cobalt px-3 py-1.5 font-mono uppercase text-cobalt">Retry</button>
          </div>
        )}
        {!loaded && !error && <div role="status" className="px-4 sm:px-8 py-16 text-center font-mono text-xs text-inkmuted">Loading…</div>}
        {loaded && section === 'orders' && (
          <OrdersView orders={orders} money={formatPrice}
            onUpdate={(id, patch, code) => run(() => api.orders.patch(id, patch), `Updated #${code}`)} />
        )}
        {loaded && section === 'products' && (
          <ProductsView products={products} money={formatPrice} formOpen={formOpen} editingId={editingId}
            onEdit={(id) => { setEditingId(id); setFormOpen(true); }}
            onCloseForm={() => setFormOpen(false)}
            onSave={async (p, isNew) => {
              // keep the fields this form does not edit (description, gallery, sale price, …)
              const current = rawProducts.find((x) => x.id === p.id);
              const gallery = current?.gallery ?? [];
              const input: ProductInput = {
                ...(current ?? { active: true, gallery: [] }),
                name: p.name, sku: p.sku, badge: p.badge, price: p.price, stock: p.stock, image: p.image,
                category: p.category as CategoryType, material: p.finish as MaterialType,
                gallery: current?.image === p.image ? gallery : [p.image, ...gallery.slice(1)],
              };
              if (await run(() => (isNew ? api.products.create(input) : api.products.update(p.id, input)), `${isNew ? 'Added' : 'Updated'} "${p.name}"`)) setFormOpen(false);
            }}
            onDelete={(id) => {
              const name = products.find((p) => p.id === id)?.name;
              if (window.confirm(`Delete "${name}"? This cannot be undone.`)) void run(() => api.products.remove(id), 'Product removed');
            }}
            onStock={(id, d) => void run(() => api.products.patch(id, { stockDelta: d }), 'Stock updated')}
            onUpload={async (file) => {
              try {
                return (await api.uploads.image(file)).url;
              } catch (err) {
                toast(err instanceof Error ? err.message : 'Upload failed');
                return null;
              }
            }} />
        )}
      </main>

      <div role="status" className={`pointer-events-none fixed bottom-5 right-5 z-[60] bg-cobalt text-paper border border-paper/15 px-4 py-3 text-xs font-mono tracking-wide transition-all duration-200 ${toastMsg ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>{toastMsg}</div>
    </div>
  );
};

export const AdminStudio: React.FC = () => (
  <StorefrontProvider><CurrencyProvider><Studio /></CurrencyProvider></StorefrontProvider>
);
