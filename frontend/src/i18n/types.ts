export type Locale = 'en' | 'th' | 'lo' | 'vi';

export const LOCALES: Locale[] = ['en', 'th', 'lo', 'vi'];

/**
 * Every locale file must satisfy this interface, so a missing or misspelled
 * key in any language is a compile error. Brand name and currency codes are
 * intentionally written as-is in every locale.
 */
export interface TranslationSchema {
  common: {
    announcement: string;
    brandSubtitle: string;
    searchPlaceholder: string;
    searchButton: string;
    paymentCurrency: string;
    fxNote: string;
    chooseCurrency: string;
    chooseLanguage: string;
    menu: string;
  };
  nav: {
    home: string;
    shop: string;
    builder: string;
    journal: string;
    support: string;
  };
  home: {
    kicker: string;
    titleA: string;
    titleB: string;
    subtitle: string;
    shop: string;
    build: string;
    sinceLine: string;
    bestTitle: string;
    viewAll: string;
    makeKicker: string;
    makeTitle: string;
    makeText: string;
    startBuild: string;
    value1: string;
    value1Desc: string;
    value2: string;
    value2Desc: string;
    value3: string;
    value3Desc: string;
    value4: string;
    value4Desc: string;
    heroAlt: string;
    boxAlt: string;
  };
  products: {
    kicker: string;
    title: string;
    subtitle: string;
    filters: string;
    clear: string;
    search: string;
    category: string;
    material: string;
    price: string;
    all: string;
    results: string;
    sort: string;
    featured: string;
    lowHigh: string;
    highLow: string;
    newest: string;
    add: string;
    empty: string;
    categories: {
      all: string;
      tropical: string;
      shells: string;
      waves: string;
      seaLife: string;
      letters: string;
      symbols: string;
    };
    finishes: { all: string; gold: string; silver: string; mixedMetal: string };
    badges: { bestSeller: string; new: string };
  };
  cart: {
    title: string;
    items: string;
    empty: string;
    emptyText: string;
    shop: string;
    subtotal: string;
    shippingNote: string;
    checkout: string;
    remove: string;
    close: string;
  };
  footer: {
    tagline: string;
    explore: string;
    contact: string;
    news: string;
    newsText: string;
    email: string;
    subscribe: string;
    thanks: string;
    privacy: string;
    region: string;
    hotline: string;
  };
  customizer: {
    kicker: string; title: string; subtitle: string;
    step1: string; step15: string; links: string; linkLabel: string;
    step2: string; step2Hint: string; save: string; reset: string; selectedLink: string; finish: string;
    step3: string; step3Hint: string; searchCollections: string;
    step4: string; step4Hint: string;
    step5: string; colItem: string; colQty: string; colPrice: string; colTotal: string;
    baseBracelet: string; selectedCharms: string; empty: string; remove: string;
    estimateNote: string; addToCart: string; saved: string; itemName: string;
    finishes: { gold: string; silver: string; rose: string; aqua: string; black: string; red: string; pink: string; lilac: string };
    collections: { beach: string; lucky: string; love: string; travel: string };
  };
  journal: {
    kicker: string; title: string; subtitle: string; read: string; build: string;
    ctaTitle: string; ctaText: string; share: string; linkCopied: string; close: string;
    articles: Record<'article1' | 'article2' | 'article3', { category: string; title: string; summary: string; content: string; readTime: string }>;
  };
  productDetail: {
    home: string; collection: string; quantity: string; add: string; buy: string;
    shipping: string; exchange: string; care: string; details: string; delivery: string;
    stock: string; contact: string; sku: string; relatedKicker: string; related: string;
    detailsNote: string; deliveryText: string;
  };
  account: { label: string };
  adminLogin: {
    studio: string; panelHeadline: string; panelText: string; panelRow1: string; panelRow2: string; panelRow3: string; estLine: string; version: string; backLink: string; eyebrow: string; title: string; subtitle: string; emailLabel: string; emailPlaceholder: string; passwordLabel: string; show: string; hide: string; forgot: string; keepSigned: string; submit: string; submitting: string; errorRequired: string; errorInvalid: string; errorNetwork: string; errorNoAccount: string; recoveryTitle: string; recoveryText: string; recoveryClose: string; checking: string; footerNotice: string; copyright: string; signOut: string; language: string;
  };
  checkout: {
    title: string; secure: string; contact: string; shipping: string; payment: string; payIn: string;
    cod: string; order: string; summary: string; pricesIn: string; subtotal: string; shippingFee: string;
    free: string; total: string; fxNote: string;
    fields: { email: string; first: string; last: string; address: string; city: string; phone: string; note: string };
  };
  store: {
    loading: string;
    errorTitle: string;
    retry: string;
    soldOut: string;
    notFoundTitle: string;
    notFoundText: string;
    noProducts: string;
    noStories: string;
    noFaq: string;
    noCharms: string;
    resolveIssues: string;
    reviewBag: string;
    reviewBagLink: string;
    errEmail: string;
    errRequired: string;
    errPhone: string;
    errAddress: string;
    placing: string;
    orderFailed: string;
    thanksTitle: string;
    orderCode: string;
    totalToPay: string;
    paymentLabel: string;
    statusLabel: string;
    codNote: string;
    cartGone: string;
    cartOut: string;
    cartOnly: string;
    cartAllInBag: string;
    cartAddedPartial: string;
    cartNotEnough: string;
    cartMax: string;
  };
  support: {
    kicker: string; title: string; subtitle: string;
    sizing: string; sizingDesc: string; delivery: string; deliveryDesc: string; care: string; careDesc: string;
    faqs: [FaqItem, FaqItem, FaqItem, FaqItem, FaqItem];
  };
}

export interface FaqItem { q: string; a: string }
