import type { Charm, FAQItem, LookbookArticle } from '../types';

/** Typed client for the public storefront API (`/api` is proxied to the backend by Vite). */

export interface RateOption {
  code: string;
  label: string;
  symbol: string;
  rateFromVND: number;
  decimals: number;
}

export interface StorefrontSettings {
  storeName?: string;
  tagline?: string;
  email?: string;
  phone?: string;
  address?: string;
  announcement?: string;
  shippingFee: number;
  freeShippingThreshold: number;
  braceletBasePrice: number;
  rates: RateOption[];
}

export interface AboutContent {
  kicker?: string;
  title?: string;
  storyTitle?: string;
  storyText?: string;
}

export interface StorefrontData {
  products: Charm[];
  journal: LookbookArticle[];
  faq: FAQItem[];
  about: AboutContent | null;
  settings: StorefrontSettings;
}

export class StorefrontApiError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 12000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON (e.g. proxy error page) */ }
    if (!res.ok) throw new StorefrontApiError(body?.error ?? `Request failed (${res.status})`, res.status);
    if (body === null) throw new StorefrontApiError('Unexpected response from server', res.status);
    return body as T;
  } catch (err) {
    if (err instanceof StorefrontApiError) throw err;
    if ((err as Error)?.name === 'AbortError') throw new StorefrontApiError('The server took too long to respond.');
    throw new StorefrontApiError('Cannot reach the server. Check your connection and try again.');
  } finally {
    window.clearTimeout(timer);
  }
}

export const fetchStorefront = () => request<StorefrontData>('/storefront');

export interface OrderCustomer {
  firstName: string; lastName: string; email: string; phone: string; address: string; city: string; note?: string;
}

export type OrderLineInput =
  | { type: 'charm'; productId: string; quantity: number }
  | {
      type: 'custom-bracelet';
      quantity: number;
      bracelet: {
        finishId: string; finishLabel: string; linkCount: number;
        /** `position` is 1-based on the wire */
        links: { position: number; productId: string }[];
      };
    };

export interface CreateOrderRequest {
  customer: OrderCustomer;
  lines: OrderLineInput[];
  payCurrency: string;
  idempotencyKey: string;
}

export interface CreateOrderResponse {
  code: string; total: number; status: string; paymentMethod: string; duplicate: boolean;
}

export const createOrder = (payload: CreateOrderRequest) =>
  request<CreateOrderResponse>('/orders', {
    method: 'POST',
    headers: { 'Idempotency-Key': payload.idempotencyKey },
    body: JSON.stringify(payload),
  }, 20000);
