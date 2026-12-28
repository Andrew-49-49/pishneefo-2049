import React, { useRef, useState } from 'react';
import { AlertCircle, Banknote, CheckCircle2, Truck } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useCurrency } from '../context/CurrencyContext';
import { useStorefront } from '../context/StorefrontContext';
import { createOrder, CreateOrderResponse, OrderLineInput, StorefrontApiError } from '../services/storefrontApi';
import { useLanguage } from '../context/LanguageContext';

type FormState = { email: string; firstName: string; lastName: string; phone: string; address: string; city: string; note: string };
const EMPTY: FormState = { email: '', firstName: '', lastName: '', phone: '', address: '', city: '', note: '' };
const newKey = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

export const CheckoutPage: React.FC = () => {
  const { cart, cartSubtotal, cartIssues, shippingFor, clearCart, navigateTo, setIsCartOpen } = useShop();
  const { reload } = useStorefront();
  const { t, messages } = useLanguage();
  const fields = messages.checkout.fields;
  const { currency, setCurrency, formatPrice, options } = useCurrency();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<CreateOrderResponse | null>(null);
  const submitLock = useRef(false);   // synchronous guard against double clicks
  const idemKey = useRef(newKey());   // reused when the outcome of a request is unknown → backend never creates two orders

  const shipping = shippingFor(cartSubtotal);
  const errors: Partial<Record<keyof FormState, string>> = {};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) errors.email = t('store.errEmail');
  if (!form.firstName.trim()) errors.firstName = t('store.errRequired');
  if (!form.lastName.trim()) errors.lastName = t('store.errRequired');
  if (form.phone.replace(/\D/g, '').length < 6) errors.phone = t('store.errPhone');
  if (form.address.trim().length < 4) errors.address = t('store.errAddress');
  if (!form.city.trim()) errors.city = t('store.errRequired');
  const hasIssues = Object.keys(cartIssues).length > 0;
  const inputClass = 'w-full rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white';
  const fieldProps = (k: keyof FormState, autoComplete: string) => ({
    value: form[k], name: k, autoComplete, disabled: submitting,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value })),
    'aria-invalid': touched && !!errors[k], 'aria-describedby': touched && errors[k] ? `err-${k}` : undefined,
  });
  const err = (k: keyof FormState) => touched && errors[k] ? <p id={`err-${k}`} className="mt-1 ml-2 text-[11px] text-rose-600">{errors[k]}</p> : null;

  const toLines = (): OrderLineInput[] => cart.map((item) => item.type === 'charm'
    ? { type: 'charm', productId: item.charm!.id, quantity: item.quantity }
    : {
        type: 'custom-bracelet', quantity: item.quantity,
        bracelet: {
          finishId: item.customBracelet!.finishId ?? 'gold', finishLabel: item.customBracelet!.finishLabel ?? 'Gold',
          linkCount: item.customBracelet!.linkCount,
          // builder positions are 0-based; the backend contract is 1-based
          links: item.customBracelet!.links.filter((l) => l.charm).map((l) => ({ position: l.position + 1, productId: l.charm!.id })),
        },
      });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current || cart.length === 0) return;
    setTouched(true);
    if (Object.keys(errors).length > 0 || hasIssues) return;
    submitLock.current = true;
    setSubmitting(true);
    setServerError(null);
    try {
      const result = await createOrder({
        customer: { firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone, address: form.address, city: form.city, note: form.note || undefined },
        lines: toLines(), payCurrency: currency, idempotencyKey: idemKey.current,
      });
      clearCart();               // only after the backend confirmed the order
      setIsCartOpen(false);
      setPlaced(result);
      idemKey.current = newKey();
      void reload();             // stock changed — refresh the catalog
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const apiErr = error instanceof StorefrontApiError ? error : null;
      setServerError(apiErr?.message ?? t('store.orderFailed'));
      // 4xx = rejected, nothing created → next attempt is a fresh order; otherwise keep the key so a retry cannot duplicate
      if (apiErr && apiErr.status >= 400 && apiErr.status < 500) idemKey.current = newKey();
      if (apiErr && (apiErr.status === 409 || apiErr.status === 400)) void reload();
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  if (placed) {
    return (
      <div className="min-h-[70vh] bg-gradient-to-b from-sky-100 via-white to-white grid place-items-center px-4 py-14">
        <div className="ocean-card max-w-lg w-full p-8 sm:p-10 text-center" role="status">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" strokeWidth={1.5} />
          <h1 className="font-serif text-3xl text-sky-950 mt-4">{t('store.thanksTitle')}</h1>
          <p className="mt-2 text-sm text-slate-500">{t('store.orderCode')}</p>
          <div className="mt-1 text-2xl font-bold tracking-wider text-sky-900" data-testid="order-code">{placed.code}</div>
          <div className="mt-5 rounded-2xl bg-sky-50 border border-sky-100 p-4 text-sm text-slate-600 text-left space-y-1.5">
            <div className="flex justify-between"><span>{t('store.totalToPay')}</span><strong className="text-sky-950">{formatPrice(placed.total)}</strong></div>
            <div className="flex justify-between"><span>{t('store.paymentLabel')}</span><strong className="text-sky-950">{t('checkout.cod')}</strong></div>
            <div className="flex justify-between"><span>{t('store.statusLabel')}</span><strong className="text-sky-950 capitalize">{placed.status}</strong></div>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-400">{t('store.codNote')}</p>
          <button onClick={() => navigateTo('shop')} className="mt-7 rounded-full bg-sky-600 text-white px-7 py-3.5 text-xs font-bold uppercase tracking-wider hover:bg-sky-700">{t('cart.shop')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-100 via-white to-white">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div><p className="text-[10px] tracking-[0.2em] font-bold text-sky-700">PISHNEEFO 2049</p><h1 className="font-serif text-4xl text-sky-950 mt-1">{t('checkout.title')}</h1></div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400"><Truck className="w-4 h-4 text-sky-700" /> {t('checkout.secure')}</div>
        </div>

        <div className="grid lg:grid-cols-[1fr_430px] gap-8 lg:gap-10 items-start">
          <form onSubmit={submit} noValidate className="space-y-7">
            <section className="ocean-card p-5 sm:p-7">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-sky-950 mb-4">{t('checkout.contact')}</h2>
              <input type="email" placeholder={fields.email} className={inputClass} {...fieldProps('email', 'email')} />{err('email')}
            </section>

            <section className="ocean-card p-5 sm:p-7">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-sky-950 mb-4">{t('checkout.shipping')}</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><input placeholder={fields.first} className={inputClass} {...fieldProps('firstName', 'given-name')} />{err('firstName')}</div>
                <div><input placeholder={fields.last} className={inputClass} {...fieldProps('lastName', 'family-name')} />{err('lastName')}</div>
                <div className="sm:col-span-2"><input placeholder={fields.phone} className={inputClass} {...fieldProps('phone', 'tel')} />{err('phone')}</div>
                <div className="sm:col-span-2"><input placeholder={fields.address} className={inputClass} {...fieldProps('address', 'street-address')} />{err('address')}</div>
                <div className="sm:col-span-2"><input placeholder={fields.city} className={inputClass} {...fieldProps('city', 'address-level2')} />{err('city')}</div>
                <textarea placeholder={fields.note} maxLength={500} className={`${inputClass} sm:col-span-2 min-h-24 resize-none`} {...fieldProps('note', 'off')} />
              </div>
            </section>

            <section className="ocean-card p-5 sm:p-7">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-sky-950">{t('checkout.payment')}</h2>
                <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-sky-800"><Banknote className="w-4 h-4" /> {t('checkout.payIn', { currency })}</div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2 mb-4">
                {options.map((item) => (
                  <button type="button" key={item.code} onClick={() => setCurrency(item.code)} className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${currency === item.code ? 'border-sky-500 bg-sky-100 text-sky-950 font-semibold shadow-sm' : 'border-sky-200 bg-white text-slate-600 hover:border-sky-300'}`}>
                    <div className="flex items-center justify-between gap-3"><span>{item.label}</span><strong>{item.symbol} {item.code}</strong></div>
                  </button>
                ))}
              </div>
              <label className="rounded-2xl border border-sky-300 bg-sky-50 p-4 flex items-center gap-3 text-sm text-sky-950"><input type="radio" readOnly checked className="accent-sky-700" /> {t('checkout.cod')}</label>
              <p className="mt-3 text-[11px] leading-5 text-slate-400">{t('checkout.fxNote')}</p>
            </section>

            {hasIssues && <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><div>{t('store.reviewBag')} <button type="button" onClick={() => setIsCartOpen(true)} className="underline font-semibold">{t('store.reviewBagLink')}</button></div></div>}
            {serverError && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 flex gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><div>{serverError}</div></div>}
            <button type="submit" disabled={cart.length === 0 || submitting || hasIssues} aria-busy={submitting} className="w-full rounded-full bg-sky-950 disabled:bg-slate-300 text-white py-4 text-xs font-bold uppercase tracking-[0.12em] shadow-lg hover:bg-sky-800">{submitting ? t('store.placing') : `${t('checkout.order')} — ${formatPrice(cartSubtotal + shipping)}`}</button>
          </form>

          <aside className="ocean-card p-5 sm:p-7 h-fit lg:sticky lg:top-[140px]">
            <h2 className="font-serif text-2xl text-sky-950">{t('checkout.summary')}</h2>
            <div className="mt-2 inline-flex rounded-full bg-cyan-100 text-sky-950 px-3 py-1 text-[10px] font-bold">{t('checkout.pricesIn', { currency })}</div>
            <div className="mt-6 space-y-4">
              {cart.length === 0 && <div className="rounded-2xl bg-sky-50 p-5 text-sm text-slate-400 text-center">{t('cart.empty')}<div><button type="button" onClick={() => navigateTo('shop')} className="mt-3 text-sky-700 underline text-xs font-semibold">{t('cart.shop')}</button></div></div>}
              {cart.map((item) => {
                const image = item.charm?.image || item.customBracelet?.links.find((link) => link.charm)?.charm?.image;
                const name = item.charm?.name || t('customizer.itemName');
                return (
                  <div key={item.id} className="flex gap-3 border-b border-sky-100 pb-4">
                    <div className="w-16 h-16 rounded-2xl bg-sky-50 overflow-hidden shrink-0 border border-sky-100">{image && <img src={image} alt={name} className="w-full h-full object-cover" />}</div>
                    <div className="flex-1 min-w-0"><div className="text-sm font-medium text-slate-700 line-clamp-2">{name}</div><div className="text-xs text-slate-400 mt-1">× {item.quantity}</div>{cartIssues[item.id] && <div className="text-[11px] text-rose-600 mt-1">{cartIssues[item.id]}</div>}</div>
                    <div className="text-sm font-bold text-sky-950">{formatPrice(item.unitPrice * item.quantity)}</div>
                  </div>
                );
              })}
            </div>
            <div className="border-t border-sky-100 mt-6 pt-5 space-y-3 text-sm text-slate-600">
              <div className="flex justify-between"><span>{t('checkout.subtotal')}</span><span>{formatPrice(cartSubtotal)}</span></div>
              <div className="flex justify-between"><span>{t('checkout.shippingFee')}</span><span>{shipping === 0 ? t('checkout.free') : formatPrice(shipping)}</span></div>
              <div className="flex justify-between border-t border-sky-100 pt-4 text-base font-bold text-sky-950"><span>{t('checkout.total')}</span><span className="text-sky-950">{formatPrice(cartSubtotal + shipping)}</span></div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
