import React, { useMemo, useState } from 'react';
import { ORDER_STATUSES, OrderStatus, StudioOrder } from './data';
import type { Order } from '../admin/types';
import { Drawer, SearchInput, labelCls, monoFieldCls } from './ui';

const STATUS_STYLES: Record<OrderStatus, string> = {
  Pending: 'border-amber-600/40 bg-amber-50 text-amber-900',
  Assembling: 'border-cobalt/40 bg-skybrand/35 text-cobalt',
  Shipped: 'border-emerald-700/35 bg-emerald-50 text-emerald-900',
  Completed: 'border-hairline bg-stonewarm text-inkmuted',
  Cancelled: 'border-red-700/35 bg-red-50 text-red-900',
};
const th = 'py-3 font-medium';

export interface OrderPatch {
  fulfillmentStatus?: Order['fulfillmentStatus'];
  paymentStatus?: 'paid';
  trackingNumber?: string;
}

const summarize = (o: StudioOrder) => {
  const first = o.items[0];
  if (!first) return '—';
  return first.type === 'custom'
    ? `${first.finish} · ${first.sizeLinks} links (${first.links.length} charms)`
    : o.items.map((i) => (i.type === 'charm' ? `${i.qty}× ${i.name.replace(' Italian Charm', '')}` : '')).join(', ');
};

interface Props {
  orders: StudioOrder[];
  money: (vnd: number) => string;
  onUpdate: (id: string, patch: OrderPatch, code: string) => Promise<boolean>;
}

export const OrdersView: React.FC<Props> = ({ orders, money, onUpdate }) => {
  const [filter, setFilter] = useState<'All' | OrderStatus>('All');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const kpis = useMemo(() => ({
    pending: orders.filter((o) => o.status === 'Pending').length,
    value: orders.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + o.total, 0),
    custom: orders.filter((o) => o.items.some((i) => i.type === 'custom')).length,
    done: orders.filter((o) => o.status === 'Shipped' || o.status === 'Completed').length,
  }), [orders]);

  const q = query.trim().toLowerCase();
  const rows = orders.filter((o) => (filter === 'All' || o.status === filter)
    && (!q || o.code.toLowerCase().includes(q) || o.customer.toLowerCase().includes(q) || o.location.toLowerCase().includes(q)));
  const active = orders.find((o) => o.id === openId) || null;

  return (
    <section className="flex-1">
      <div className="border-b border-hairline grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-hairline">
        {([['Pending Orders', String(kpis.pending)], ['Total Order Value', money(kpis.value)], ['Custom Bracelets', String(kpis.custom)], ['Shipped / Done', String(kpis.done)]] as const).map(([label, value]) => (
          <div key={label} className="px-5 sm:px-8 py-6"><span className={`${labelCls} mb-2`}>{label}</span><span className="font-serif text-4xl text-cobalt leading-none">{value}</span></div>
        ))}
      </div>

      <div className="px-4 sm:px-8 py-5 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stonewarm/40">
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono uppercase tracking-[0.12em]">
          {(['All', ...ORDER_STATUSES] as const).map((st) => {
            const count = st === 'All' ? orders.length : orders.filter((o) => o.status === st).length;
            return (
              <button key={st} type="button" onClick={() => setFilter(st)} className={`pb-1 border-b-2 transition-colors ${filter === st ? 'border-cobalt text-cobalt font-medium' : 'border-transparent text-inkmuted hover:text-cobalt'}`}>
                {st} <span className="text-[10px] opacity-70">({count})</span>
              </button>
            );
          })}
        </div>
        <SearchInput value={query} onChange={setQuery} placeholder="Search order ID or customer..." />
      </div>

      <div className="px-4 sm:px-8 py-6 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-cobalt font-mono text-[10px] uppercase tracking-[0.15em] text-inkmuted">
              <th className={`${th} pr-4`}>Order</th><th className={`${th} px-4`}>Customer</th><th className={`${th} px-4`}>Ordered Items</th>
              <th className={`${th} px-4 text-right`}>Total</th><th className={`${th} px-4`}>Status</th><th className={`${th} pl-4 text-right`}>Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline text-xs">
            {rows.map((o) => (
              <tr key={o.id} className="hover:bg-stonewarm/50 transition-colors">
                <td className="py-4 pr-4"><button type="button" onClick={() => setOpenId(o.id)} className="font-mono font-medium text-cobalt hover:underline underline-offset-4">#{o.code}</button><span className="block font-mono text-[10px] text-inkmuted mt-0.5">{o.date}</span></td>
                <td className="py-4 px-4"><span className="block font-medium text-cobalt">{o.customer}</span><span className="block text-[11px] text-inkmuted">{o.location}</span></td>
                <td className="py-4 px-4">
                  {o.items.some((i) => i.type === 'custom') && <span className="inline-block font-mono text-[9px] uppercase tracking-wider bg-sunbrand/45 text-cobalt border border-cobalt/20 px-1.5 py-0.5 mr-1.5">Custom Build</span>}
                  <span className="text-cobalt">{summarize(o)}</span>
                </td>
                <td className="py-4 px-4 text-right font-mono font-medium text-cobalt">{money(o.total)}</td>
                <td className="py-4 px-4"><span className={`inline-block border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${STATUS_STYLES[o.status]}`}>{o.status}</span></td>
                <td className="py-4 pl-4 text-right"><button type="button" onClick={() => setOpenId(o.id)} className="font-mono text-[11px] uppercase tracking-wider text-cobalt border-b border-sunbrand hover:border-cobalt pb-0.5 transition-colors">Inspect →</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="py-16 text-center font-mono text-xs text-inkmuted border-b border-hairline">No orders match this filter.</div>}
      </div>

      <Drawer open={!!active} eyebrow={active?.date || 'Order Detail'} title={active ? `#${active.code}` : ''} onClose={() => setOpenId(null)}>
        {active && <OrderDetail key={`${active.id}-${active.status}`} order={active} money={money} onSave={(patch) => void onUpdate(active.id, patch, active.code)} />}
      </Drawer>
    </section>
  );
};

const OrderDetail: React.FC<{ order: StudioOrder; money: (usd: number) => string; onSave: (p: OrderPatch) => void }> = ({ order, money, onSave }) => {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [tracking, setTracking] = useState(order.tracking);
  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
      <div className="border border-hairline p-4 space-y-1.5 text-xs">
        <span className={`${labelCls} mb-2`}>Customer &amp; Shipping</span>
        <p className="font-medium text-cobalt text-sm">{order.customer}</p>
        <p className="text-inkmuted">{order.address}</p>
        <p className="font-mono text-[11px] text-cobalt">{order.phone} · {order.location}</p>
      </div>

      <div className="border border-hairline p-4 space-y-4">
        <div>
          <label htmlFor="od-status" className={`${labelCls} mb-1.5`}>Order Status</label>
          <select id="od-status" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)} className={monoFieldCls}>
            {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="od-tracking" className={`${labelCls} mb-1.5`}>Tracking Number</label>
          <div className="flex gap-2">
            <input id="od-tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. HAL-884120LA" className={`flex-1 ${monoFieldCls}`} />
            <button type="button" onClick={() => {
              if (status === 'Cancelled' && order.status !== 'Cancelled' && !window.confirm('Cancel this order? Stock is returned and this cannot be undone.')) return;
              onSave({ fulfillmentStatus: status.toLowerCase() as OrderPatch['fulfillmentStatus'], trackingNumber: tracking.trim() });
            }} className="bg-cobalt hover:bg-cobalt-deep text-paper px-4 py-2 font-mono text-[11px] uppercase tracking-wider transition-colors">Save</button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div><span className={labelCls}>Payment (COD)</span><span className="font-mono text-xs text-cobalt">{order.paid ? 'Paid' : 'Not paid'}</span></div>
          {!order.paid && order.status !== 'Cancelled' && (
            <button type="button" onClick={() => { if (window.confirm('Confirm that the cash for this order has been received?')) onSave({ paymentStatus: 'paid' }); }}
              className="border border-hairline hover:border-cobalt px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-cobalt">Mark paid</button>
          )}
        </div>
      </div>

      <div>
        <span className={`${labelCls} mb-3`}>Ordered Items</span>
        <div className="space-y-3">
          {order.items.map((item, idx) => item.type === 'custom' ? (
            <div key={idx} className="border border-cobalt/30 bg-stonewarm/50 p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] bg-sunbrand text-cobalt px-2 py-0.5">Assembly Blueprint</span>
                <span className="font-mono text-xs font-medium text-cobalt">{money(item.price)}</span>
              </div>
              <p className="text-sm font-medium text-cobalt mb-1">{item.name}</p>
              <p className="font-mono text-[11px] text-inkmuted mb-4">{item.qty}× · {item.finish} · {item.sizeLinks} links · {item.links.length} charms to snap</p>
              <div className="bg-paper border border-hairline px-3 py-1">
                {[...item.links].sort((a, b) => a.pos - b.pos).map((l) => (
                  <div key={l.pos} className="flex items-center gap-3 py-2 border-b border-hairline last:border-b-0">
                    <span className="w-8 font-mono text-[11px] font-medium text-cobalt">#{l.pos}</span>
                    <img src={l.img} alt={l.charm} className="w-8 h-8 border border-hairline object-cover shrink-0" />
                    <span className="text-xs text-cobalt">{l.charm}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div key={idx} className="flex items-center justify-between gap-3 py-3 border-b border-hairline">
              <div className="flex items-center gap-3">
                <img src={item.img} alt={item.name} className="w-10 h-10 border border-hairline object-cover shrink-0" />
                <div><span className="block text-xs font-medium text-cobalt">{item.name}</span><span className="font-mono text-[10px] text-inkmuted">Qty {item.qty}</span></div>
              </div>
              <span className="font-mono text-xs text-cobalt">{money(item.price)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-cobalt flex items-baseline justify-between">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-inkmuted">Order Total</span>
        <span className="font-serif text-3xl text-cobalt">{money(order.total)}</span>
      </div>
    </div>
  );
};
