import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../admin/api';
import type { AdminDB, AdminProduct, Order } from '../admin/types';
import type { OrderStatus, StudioOrder, StudioProduct } from './data';
import { ADMIN_LOGIN, goTo } from './nav';

const title = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)) as OrderStatus;

const toStudioProduct = (p: AdminProduct): StudioProduct => ({
  id: p.id, sku: p.sku ?? '', name: p.name, category: p.category, finish: p.material,
  price: p.price, stock: p.stock ?? 0, badge: p.badge ?? '', image: p.image, active: p.active,
});

const toStudioOrder = (o: Order): StudioOrder => ({
  id: o.id,
  code: o.code,
  date: new Date(o.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  customer: `${o.customer.firstName} ${o.customer.lastName}`.trim(),
  location: o.customer.city,
  phone: o.customer.phone,
  address: o.customer.address,
  status: title(o.fulfillmentStatus ?? 'pending'),
  paid: o.paymentStatus === 'paid',
  tracking: o.trackingNumber ?? '',
  total: o.total,
  items: o.lines.map((l) => (l.bracelet
    ? {
        type: 'custom', name: l.name, finish: l.bracelet.finishLabel, qty: l.quantity, sizeLinks: l.bracelet.linkCount,
        price: l.unitPrice * l.quantity,
        links: l.bracelet.links.filter((k) => k.charmName).map((k) => ({ pos: k.position, charm: k.charmName!, img: k.image ?? '' })),
      }
    : { type: 'charm', name: l.name, qty: l.quantity, price: l.unitPrice * l.quantity, img: l.image ?? '' })),
});

/** Loads the admin snapshot, and runs each change on the server before reloading it. */
export function useStudioData(notify: (msg: string) => void) {
  const [db, setDb] = useState<AdminDB | null>(null);
  const [error, setError] = useState('');

  const fail = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) { goTo(ADMIN_LOGIN, true); return ''; }
    return err instanceof Error ? err.message : 'Something went wrong.';
  }, []);

  const reload = useCallback(async () => {
    try {
      setDb(await api.db.load());
      setError('');
    } catch (err) {
      setError(fail(err));
    }
  }, [fail]);

  useEffect(() => {
    void reload();
    const onFocus = () => void reload();   // pick up orders placed while the tab was in the background
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reload]);

  /** Resolves true on success; shows the server's reason otherwise. */
  const run = useCallback(async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      notify(success);
      await reload();
      return true;
    } catch (err) {
      const message = fail(err);
      if (message) notify(message);
      return false;
    }
  }, [fail, notify, reload]);

  return {
    loaded: db !== null,
    error,
    reload,
    run,
    rawProducts: db?.products ?? [],
    products: (db?.products ?? []).map(toStudioProduct),
    orders: (db?.orders ?? []).map(toStudioOrder),
  };
}
