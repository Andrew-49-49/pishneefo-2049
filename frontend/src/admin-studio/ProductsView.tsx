import React, { useState } from 'react';
import { BADGES, CATEGORIES, FINISHES, PRESET_IMAGES, StudioProduct } from './data';
import { Drawer, SearchInput, fieldCls, labelCls, monoFieldCls } from './ui';

const th = 'py-3 font-medium';

interface Props {
  products: StudioProduct[];
  money: (vnd: number) => string;
  formOpen: boolean;
  editingId: string | null;
  onEdit: (id: string) => void;
  onCloseForm: () => void;
  onSave: (p: StudioProduct, isNew: boolean) => void;
  onDelete: (id: string) => void;
  onStock: (id: string, delta: number) => void;
  onUpload: (file: File) => Promise<string | null>;
}

export const ProductsView: React.FC<Props> = ({ products, money, formOpen, editingId, onEdit, onCloseForm, onSave, onDelete, onStock, onUpload }) => {
  const [cat, setCat] = useState('All');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = products.filter((p) => (cat === 'All' || p.category === cat) && (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)));
  const editing = products.find((p) => p.id === editingId) || null;

  return (
    <section className="flex-1">
      <div className="px-4 sm:px-8 py-5 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stonewarm/40">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter category" value={cat} onChange={(e) => setCat(e.target.value)} className="bg-paper border border-hairline hover:border-cobalt px-3 py-2 font-mono text-xs text-cobalt focus:outline-none focus:border-cobalt">
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <span className="font-mono text-[11px] text-inkmuted ml-2">{rows.length} product{rows.length === 1 ? '' : 's'}</span>
        </div>
        <SearchInput value={query} onChange={setQuery} placeholder="Search charm name or SKU..." />
      </div>

      <div className="px-4 sm:px-8 py-6 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-cobalt font-mono text-[10px] uppercase tracking-[0.15em] text-inkmuted">
              <th className={`${th} pr-4`}>Product</th><th className={`${th} px-4`}>Category</th><th className={`${th} px-4`}>Finish</th>
              <th className={`${th} px-4 text-right`}>Price</th><th className={`${th} px-4 text-center`}>Stock</th><th className={`${th} pl-4 text-right`}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline text-xs">
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-stonewarm/50 transition-colors">
                <td className="py-3.5 pr-4"><div className="flex items-center gap-3">
                  <div className="w-11 h-11 bg-stonewarm border border-hairline shrink-0 overflow-hidden"><img src={p.image} alt={p.name} className="w-full h-full object-cover" /></div>
                  <div><span className="block font-medium text-cobalt">{p.name}</span><span className="font-mono text-[10px] text-inkmuted">{p.sku}{p.badge ? ` · ${p.badge}` : ''}</span></div>
                </div></td>
                <td className="py-3.5 px-4 font-mono text-[11px] text-inkmuted">{p.category}</td>
                <td className="py-3.5 px-4 font-mono text-[11px] text-cobalt">{p.finish}</td>
                <td className="py-3.5 px-4 text-right font-mono font-medium text-cobalt">{money(p.price)}</td>
                <td className="py-3.5 px-4"><div className="flex items-center justify-center gap-1">
                  <button type="button" aria-label="Decrease stock" onClick={() => onStock(p.id, -1)} className="w-6 h-6 border border-hairline hover:border-cobalt font-mono text-xs text-cobalt">−</button>
                  <span className={`w-9 text-center font-mono text-xs ${p.stock <= 8 ? 'text-amber-700 font-semibold' : 'text-cobalt'}`}>{p.stock}</span>
                  <button type="button" aria-label="Increase stock" onClick={() => onStock(p.id, 1)} className="w-6 h-6 border border-hairline hover:border-cobalt font-mono text-xs text-cobalt">+</button>
                </div></td>
                <td className="py-3.5 pl-4 text-right space-x-3 font-mono text-[11px] uppercase tracking-wider">
                  <button type="button" onClick={() => onEdit(p.id)} className="text-cobalt hover:underline underline-offset-4">Edit</button>
                  <button type="button" onClick={() => onDelete(p.id)} className="text-inkmuted hover:text-red-700">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="py-16 text-center font-mono text-xs text-inkmuted border-b border-hairline">No products match this filter.</div>}
      </div>

      <Drawer open={formOpen} eyebrow="Catalog Editor" title={editing ? 'Edit Charm' : 'Add New Charm'} onClose={onCloseForm}>
        {formOpen && <ProductForm key={editing?.id || 'new'} product={editing} count={products.length} money={money} onUpload={onUpload} onCancel={onCloseForm} onSave={(p) => onSave(p, !editing)} />}
      </Drawer>
    </section>
  );
};

const ProductForm: React.FC<{ product: StudioProduct | null; count: number; money: (vnd: number) => string; onUpload: (file: File) => Promise<string | null>; onCancel: () => void; onSave: (p: StudioProduct) => void }> = ({ product, count, money, onUpload, onCancel, onSave }) => {
  const [f, setF] = useState({
    name: product?.name ?? '', sku: product?.sku ?? `PF-0${count + 28}`, badge: product?.badge ?? 'New',
    category: product?.category ?? 'Tropical', finish: product?.finish ?? 'Gold',
    price: String(product?.price ?? 159000), stock: String(product?.stock ?? 25), image: product?.image ?? PRESET_IMAGES[0],
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await onUpload(file);
    if (url) setF((s) => ({ ...s, image: url }));
  };

  return (
    <form className="flex-1 overflow-y-auto px-6 py-6 space-y-5" onSubmit={(e) => {
      e.preventDefault();
      onSave({ id: product?.id ?? `p-${Date.now()}`, name: f.name.trim(), sku: f.sku.trim(), badge: f.badge, category: f.category, finish: f.finish,
        price: Math.round(Number(f.price)), stock: parseInt(f.stock, 10) || 0, image: f.image, active: product?.active ?? true });
    }}>
      <div><label htmlFor="pf-name" className={`${labelCls} mb-1.5`}>Product Name *</label><input id="pf-name" required value={f.name} onChange={set('name')} placeholder="e.g. Starlight Italian Charm" className={fieldCls} /></div>
      <div className="grid grid-cols-2 gap-4">
        <div><label htmlFor="pf-sku" className={`${labelCls} mb-1.5`}>SKU *</label><input id="pf-sku" required value={f.sku} onChange={set('sku')} className={monoFieldCls} /></div>
        <div><label htmlFor="pf-badge" className={`${labelCls} mb-1.5`}>Badge</label>
          <select id="pf-badge" value={f.badge} onChange={set('badge')} className={monoFieldCls}>{BADGES.map((b) => <option key={b} value={b}>{b || 'None'}</option>)}</select></div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div><label htmlFor="pf-cat" className={`${labelCls} mb-1.5`}>Category</label>
          <select id="pf-cat" value={f.category} onChange={set('category')} className={monoFieldCls}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label htmlFor="pf-fin" className={`${labelCls} mb-1.5`}>Finish</label>
          <select id="pf-fin" value={f.finish} onChange={set('finish')} className={monoFieldCls}>{FINISHES.map((c) => <option key={c}>{c}</option>)}</select></div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div><label htmlFor="pf-price" className={`${labelCls} mb-1.5`}>Price (VND) *</label>
          <input id="pf-price" type="number" step="1" min="1" required value={f.price} onChange={set('price')} className={monoFieldCls} />
          <span className="block font-mono text-[10px] text-inkmuted mt-1">≈ {money(Number(f.price) || 0)}</span></div>
        <div><label htmlFor="pf-stock" className={`${labelCls} mb-1.5`}>Stock Qty *</label><input id="pf-stock" type="number" min="0" required value={f.stock} onChange={set('stock')} className={monoFieldCls} /></div>
      </div>
      <div>
        <span className={`${labelCls} mb-2`}>Product Photo</span>
        <div className="grid grid-cols-4 gap-2 mb-3">
          {PRESET_IMAGES.map((img) => (
            <button key={img} type="button" onClick={() => setF((s) => ({ ...s, image: img }))} className={`aspect-square border overflow-hidden ${f.image === img ? 'border-cobalt ring-2 ring-sunbrand' : 'border-hairline'}`}>
              <img src={img} alt="Charm studio preset" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
        {!PRESET_IMAGES.includes(f.image) && <img src={f.image} alt="Selected upload" className="w-16 h-16 border border-hairline object-cover mb-3" />}
        <label className="block border border-dashed border-hairline hover:border-cobalt bg-stonewarm/40 px-3 py-2.5 text-center cursor-pointer transition-colors">
          <span className="font-mono text-[11px] text-cobalt">Or upload image from device</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void upload(e)} />
        </label>
      </div>
      <div className="pt-4 border-t border-hairline flex items-center gap-3">
        <button type="submit" className="flex-1 bg-cobalt hover:bg-cobalt-deep text-paper py-3.5 text-xs font-mono uppercase tracking-[0.14em] transition-colors">Save Product</button>
        <button type="button" onClick={onCancel} className="border border-hairline hover:border-cobalt px-5 py-3.5 text-xs font-mono uppercase tracking-[0.12em] text-cobalt transition-colors">Cancel</button>
      </div>
    </form>
  );
};
