import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { PageType, Charm, CartItem, CustomBracelet, CategoryType, MaterialType, PriceRangeType } from '../types';
import { useStorefront } from './StorefrontContext';
import type { StorefrontSettings } from '../services/storefrontApi';
import { useCurrency } from './CurrencyContext';
import { useLanguage } from '../context/LanguageContext';

interface ShopContextType {
  activePage: PageType;
  setActivePage: (page: PageType) => void;
  selectedProductId: string;
  setSelectedProductId: (id: string) => void;
  navigateTo: (page: PageType, productId?: string) => void;
  cart: CartItem[];
  addToCart: (charm: Charm, quantity?: number) => void;
  addCustomBraceletToCart: (bracelet: CustomBracelet) => void;
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  clearCart: () => void;
  /** Human-readable problems per cart item id (unavailable / not enough stock). Empty = cart is valid. */
  cartIssues: Record<string, string>;
  cartSettings: StorefrontSettings | null;
  shippingFor: (subtotal: number) => number;
  cartCount: number;
  cartSubtotal: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  builderBracelet: CustomBracelet;
  setBuilderLinkCount: (count: number) => void;
  setBuilderCharmAt: (position: number, charm: Charm | null) => void;
  resetBuilder: () => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedCategory: CategoryType;
  setSelectedCategory: (category: CategoryType) => void;
  priceFilter: PriceRangeType;
  setPriceFilter: (price: PriceRangeType) => void;
  materialFilter: MaterialType | 'All';
  setMaterialFilter: (material: MaterialType | 'All') => void;
  notification: string | null;
  showNotification: (msg: string) => void;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

const BUILDER_DEFAULT_LINKS = 18;
const makeBuilder = (linkCount = BUILDER_DEFAULT_LINKS, basePrice = 390000): CustomBracelet => ({
  id: 'custom-bracelet-default',
  linkCount,
  sizeLabel: `${linkCount} links · Standard size`,
  basePrice,
  links: Array.from({ length: linkCount }, (_, index) => ({ position: index, charm: null })),
});

const CART_KEY = 'pishneefo-cart-v1';
const loadCart = (): CartItem[] => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(CART_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) =>
      item && typeof item.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0 &&
      ((item.type === 'charm' && item.charm?.id) || (item.type === 'custom-bracelet' && Array.isArray(item.customBracelet?.links))));
  } catch { return []; }
};

const routeFor = (page: PageType, product?: Charm, key?: string) => {
  switch (page) {
    case 'home': return '/';
    case 'shop': return '/products';
    case 'product': return `/products/${product?.slug || product?.id || key || ''}`.replace(/\/$/, '');
    case 'checkout': return '/checkout';
    case 'faqs': return '/support';
    case 'lookbook': return '/journal';
    case 'builder': return '/custom-bracelet';
    default: return '/';
  }
};

const resolveRoute = (pathname: string) => {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { page: 'home' as PageType };
  if (clean === '/products' || clean === '/san-pham') return { page: 'shop' as PageType };
  if (clean.startsWith('/products/') || clean.startsWith('/san-pham/')) {
    const slug = clean.split('/').filter(Boolean)[1];
    // the slug is resolved against backend data by ProductDetailPage once the storefront has loaded
    return { page: 'product' as PageType, productId: slug };
  }
  if (clean === '/checkout' || clean === '/thanh-toan') return { page: 'checkout' as PageType };
  if (clean === '/support' || clean === '/cham-soc-khach-hang') return { page: 'faqs' as PageType };
  if (clean === '/journal') return { page: 'lookbook' as PageType };
  if (clean === '/custom-bracelet' || clean === '/tao-vong-tay') return { page: 'builder' as PageType };
  return { page: 'home' as PageType };
};

export const ShopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useLanguage();
  const { formatPrice } = useCurrency();
  const { data } = useStorefront();
  const products = data?.products ?? [];
  const cartSettings = data?.settings ?? null;
  const initialRoute = useMemo(() => resolveRoute(window.location.pathname), []);
  const [activePage, setActivePage] = useState<PageType>(initialRoute.page);
  const [selectedProductId, setSelectedProductId] = useState(initialRoute.productId || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>('All');
  const [priceFilter, setPriceFilter] = useState<PriceRangeType>('all');
  const [materialFilter, setMaterialFilter] = useState<MaterialType | 'All'>('All');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [rawCart, setCart] = useState<CartItem[]>(loadCart);
  const [builderState, setBuilderBracelet] = useState<CustomBracelet>(() => makeBuilder());

  useEffect(() => {
    try { window.localStorage.setItem(CART_KEY, JSON.stringify(rawCart)); } catch { /* storage full/blocked: cart stays in memory */ }
  }, [rawCart]);
  // keep tabs in sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === CART_KEY) setCart(loadCart()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const braceletBase = cartSettings?.braceletBasePrice ?? 390000;
  const builderBracelet = useMemo(() => ({ ...builderState, basePrice: braceletBase }), [builderState, braceletBase]);

  /**
   * Cart lines re-priced against the latest backend data on every render, plus a per-line problem report.
   * The backend remains the authority at checkout; this just keeps the UI honest and blocks obvious failures early.
   */
  const { cart, cartIssues } = useMemo(() => {
    const ready = !!data;
    const issues: Record<string, string> = {};
    const demand = new Map<string, number>();
    const add = (id: string, n: number) => demand.set(id, (demand.get(id) ?? 0) + n);
    for (const item of rawCart) {
      if (item.type === 'charm' && item.charm) add(item.charm.id, item.quantity);
      else item.customBracelet?.links.forEach((l) => { if (l.charm) add(l.charm.id, item.quantity); });
    }
    const check = (item: CartItem, id: string, name: string) => {
      const fresh = productById.get(id);
      if (!fresh) return t('store.cartGone', { name });
      if ((fresh.stock ?? 0) < (demand.get(id) ?? 0)) {
        return fresh.stock ? t('store.cartOnly', { n: fresh.stock, name }) : t('store.cartOut', { name });
      }
      return null;
    };
    const priced = rawCart.map((item): CartItem => {
      if (!ready) return item;
      if (item.type === 'charm' && item.charm) {
        const fresh = productById.get(item.charm.id);
        const problem = check(item, item.charm.id, item.charm.name);
        if (problem) issues[item.id] = problem;
        return fresh ? { ...item, charm: fresh, unitPrice: fresh.price } : item;
      }
      if (item.customBracelet) {
        let cost = 0;
        const links = item.customBracelet.links.map((l) => {
          if (!l.charm) return l;
          const fresh = productById.get(l.charm.id);
          const problem = check(item, l.charm.id, l.charm.name);
          if (problem && !issues[item.id]) issues[item.id] = problem;
          cost += (fresh ?? l.charm).price;
          return { ...l, charm: fresh ?? l.charm };
        });
        return { ...item, customBracelet: { ...item.customBracelet, links, basePrice: braceletBase }, unitPrice: braceletBase + cost };
      }
      return item;
    });
    return { cart: priced, cartIssues: issues };
  }, [rawCart, productById, data, braceletBase, t]);

  const shippingFor = (subtotal: number) => {
    if (!cartSettings || subtotal <= 0) return 0;
    return subtotal >= cartSettings.freeShippingThreshold ? 0 : cartSettings.shippingFee;
  };

  useEffect(() => {
    const handlePopState = () => {
      const route = resolveRoute(window.location.pathname);
      setActivePage(route.page);
      if (route.productId) setSelectedProductId(route.productId);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const showNotification = (msg: string) => {
    setNotification(msg);
    window.setTimeout(() => setNotification(null), 2800);
  };

  const navigateTo = (page: PageType, productId?: string) => {
    const product = productId ? products.find((item) => item.id === productId || item.slug === productId) : undefined;
    setActivePage(page);
    if (productId) setSelectedProductId(product?.id ?? productId);
    const nextPath = routeFor(page, product, productId);
    if (window.location.pathname !== nextPath) window.history.pushState({}, '', nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stockOf = (id: string) => productById.get(id)?.stock ?? 0;

  const addToCart = (charm: Charm, quantity = 1) => {
    const fresh = productById.get(charm.id);
    if (!fresh) return showNotification(t('store.cartGone', { name: charm.name }));
    if ((fresh.stock ?? 0) <= 0) return showNotification(t('store.cartOut', { name: fresh.name }));
    const inCart = rawCart.filter((i) => i.type === 'charm' && i.charm?.id === fresh.id).reduce((n, i) => n + i.quantity, 0);
    const room = (fresh.stock ?? 0) - inCart;
    if (room <= 0) return showNotification(t('store.cartAllInBag', { n: fresh.stock ?? 0, name: fresh.name }));
    const qty = Math.min(quantity, room);
    setCart((prev) => {
      const existing = prev.find((item) => item.type === 'charm' && item.charm?.id === fresh.id);
      if (existing) return prev.map((item) => item.id === existing.id ? { ...item, quantity: item.quantity + qty } : item);
      return [...prev, { id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type: 'charm', charm: fresh, quantity: qty, unitPrice: fresh.price }];
    });
    showNotification(qty < quantity ? t('store.cartAddedPartial', { n: qty }) : `${fresh.name} · ${t('shop.add')}`);
    setIsCartOpen(true);
  };

  const addCustomBraceletToCart = (bracelet: CustomBracelet) => {
    const bad = bracelet.links.find((l) => l.charm && !productById.get(l.charm.id));
    if (bad?.charm) return showNotification(t('store.cartGone', { name: bad.charm.name }));
    const need = new Map<string, number>();
    bracelet.links.forEach((l) => { if (l.charm) need.set(l.charm.id, (need.get(l.charm.id) ?? 0) + 1); });
    for (const [id, n] of need) {
      const inCart = rawCart.reduce((sum, i) => sum + (i.type === 'charm' && i.charm?.id === id ? i.quantity : 0)
        + (i.customBracelet?.links.filter((l) => l.charm?.id === id).length ?? 0) * (i.type === 'custom-bracelet' ? i.quantity : 0), 0);
      if (stockOf(id) < n + inCart) return showNotification(t('store.cartNotEnough', { name: productById.get(id)!.name }));
    }
    const charmsCost = bracelet.links.reduce((sum, link) => sum + (link.charm ? productById.get(link.charm.id)!.price : 0), 0);
    const unitPrice = braceletBase + charmsCost;
    setCart((prev) => [...prev, { id: `cart-bracelet-${Date.now()}`, type: 'custom-bracelet', customBracelet: { ...bracelet, basePrice: braceletBase }, quantity: 1, unitPrice }]);
    showNotification(`${t('builder.addCart')} · ${formatPrice(unitPrice)}`);
    setIsCartOpen(true);
  };

  const removeFromCart = (cartItemId: string) => setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  const updateQuantity = (cartItemId: string, quantity: number) => {
    if (quantity <= 0) return removeFromCart(cartItemId);
    const target = rawCart.find((i) => i.id === cartItemId);
    if (target?.type === 'charm' && target.charm) {
      const max = stockOf(target.charm.id);
      if (quantity > max) { showNotification(t('store.cartMax', { n: max, name: target.charm.name })); quantity = Math.max(1, max); }
    }
    setCart((prev) => prev.map((item) => item.id === cartItemId ? { ...item, quantity: Math.min(quantity, 99) } : item));
  };
  const clearCart = () => setCart([]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const setBuilderLinkCount = (count: number) => {
    setBuilderBracelet((prev) => ({
      ...prev,
      linkCount: count,
      sizeLabel: `${count} ${t('customizer.links')}`,
      links: Array.from({ length: count }, (_, index) => prev.links[index] || { position: index, charm: null }),
    }));
  };
  const setBuilderCharmAt = (position: number, charm: Charm | null) => {
    setBuilderBracelet((prev) => ({ ...prev, links: prev.links.map((link) => link.position === position ? { ...link, charm } : link) }));
  };
  const resetBuilder = () => setBuilderBracelet(makeBuilder());

  return (
    <ShopContext.Provider value={{
      activePage, setActivePage, selectedProductId, setSelectedProductId, navigateTo,
      cart, addToCart, addCustomBraceletToCart, removeFromCart, updateQuantity, clearCart,
      cartIssues, cartSettings, shippingFor, cartCount, cartSubtotal, isCartOpen, setIsCartOpen,
      builderBracelet, setBuilderLinkCount, setBuilderCharmAt, resetBuilder,
      searchQuery, setSearchQuery, selectedCategory, setSelectedCategory,
      priceFilter, setPriceFilter, materialFilter, setMaterialFilter,
      notification, showNotification,
    }}>
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => {
  const context = useContext(ShopContext);
  if (!context) throw new Error('useShop must be used within ShopProvider');
  return context;
};
