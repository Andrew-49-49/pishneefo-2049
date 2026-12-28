import React from 'react';
import { useShop } from '../context/ShopContext';
import { useStorefrontData } from '../context/StorefrontContext';
import { useCurrency } from '../context/CurrencyContext';
import { useLanguage } from '../context/LanguageContext';

const VALUES: [string, string][] = [
  ['home.value1', 'home.value1Desc'],
  ['home.value2', 'home.value2Desc'],
  ['home.value3', 'home.value3Desc'],
  ['home.value4', 'home.value4Desc'],
];

export const HomePage: React.FC = () => {
  const { navigateTo, addToCart } = useShop();
  const { t, tBadge } = useLanguage();
  const { formatPrice } = useCurrency();
  const { products } = useStorefrontData();
  const homeProducts = [...products].sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured)).slice(0, 8);

  return (
    <div className="bg-paper text-cobalt">
      {/* Hero */}
      <section className="border-b border-hairline">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-6 px-4 sm:px-8 lg:px-12 py-14 sm:py-20 lg:py-24 flex flex-col justify-between lg:border-r border-hairline">
            <div>
              <p className="eyebrow mb-6">{t('home.kicker')}</p>
              <h1 className="display-heading text-5xl sm:text-6xl lg:text-[72px] mb-6">
                {t('home.titleA')}<br />
                <span className="italic">{t('home.titleB')}</span>
              </h1>
              <p className="text-[15px] sm:text-base leading-relaxed text-inkmuted max-w-md mb-10">{t('home.subtitle')}</p>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => navigateTo('shop')} className="btn-primary">{t('home.shop')} →</button>
                <button onClick={() => navigateTo('builder')} className="btn-secondary">{t('home.build')}</button>
              </div>
            </div>
            <p className="mt-14 pt-6 border-t border-hairline mono-label text-inkmuted">{t('home.sinceLine')} · USD / THB / LAK / VND</p>
          </div>
          <div className="lg:col-span-6 bg-stonewarm min-h-[340px] sm:min-h-[460px] lg:min-h-[580px] overflow-hidden">
            <img src="/assets/hero-wrist.jpg" alt={t('home.heroAlt')} className="w-full h-full object-cover" />
          </div>
        </div>
      </section>

      {/* Products */}
      <section className="py-16 sm:py-24 border-b border-hairline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-hairline">
            <h2 className="display-heading text-4xl sm:text-5xl">{t('home.bestTitle')}</h2>
            <button onClick={() => navigateTo('shop')} className="link-mono self-start sm:self-auto">{t('home.viewAll')} →</button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10 mt-10">
            {homeProducts.length === 0 && <p className="col-span-full text-sm text-inkmuted py-10">{t('store.noProducts')}</p>}
            {homeProducts.map((product) => (
              <article key={product.id} className="group flex flex-col">
                <div className="relative aspect-square bg-stonewarm border border-hairline overflow-hidden mb-3.5">
                  <button onClick={() => navigateTo('product', product.id)} className="block w-full h-full" aria-label={product.name}>
                    <img src={product.image} alt={product.name} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  </button>
                  {product.badge && (
                    <span className="absolute top-3 left-3 bg-paper/95 text-cobalt border border-cobalt/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em]">{tBadge(product.badge)}</span>
                  )}
                  <button disabled={(product.stock ?? 0) <= 0} onClick={() => addToCart(product)} className="disabled:opacity-60 disabled:cursor-not-allowed hidden md:block absolute inset-x-0 bottom-0 bg-cobalt/95 hover:bg-cobalt-deep text-paper py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] translate-y-full group-hover:translate-y-0 focus:translate-y-0 transition-transform duration-200">
                    {(product.stock ?? 0) <= 0 ? t('store.soldOut') : `+ ${t('products.add')}`}
                  </button>
                </div>
                <button onClick={() => navigateTo('product', product.id)} className="text-left text-[14px] font-medium leading-snug hover:text-inkmuted">{product.name}</button>
                <div className="mt-1 font-mono text-xs">
                  {formatPrice(product.price)}
                  {product.originalPrice && <span className="text-inkmuted/60 line-through ml-2">{formatPrice(product.originalPrice)}</span>}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Customize banner */}
      <section className="bg-stonewarm border-b border-hairline">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-6 lg:border-r border-hairline overflow-hidden">
            <img src="/assets/bracelet-box.jpg" alt={t('home.boxAlt')} className="w-full h-full object-cover min-h-[300px] sm:min-h-[420px]" />
          </div>
          <div className="lg:col-span-6 px-4 sm:px-8 lg:px-14 py-14 sm:py-20 flex flex-col justify-center">
            <span className="mono-label text-inkmuted block mb-4">{t('home.makeKicker')}</span>
            <h2 className="display-heading text-4xl sm:text-5xl lg:text-[56px] mb-5">{t('home.makeTitle')}</h2>
            <p className="text-sm sm:text-[15px] leading-relaxed text-inkmuted max-w-md mb-9">{t('home.makeText')}</p>
            <div><button onClick={() => navigateTo('builder')} className="btn-primary px-7">{t('home.startBuild')} →</button></div>
          </div>
        </div>
      </section>

      {/* Brand values */}
      <section className="border-b border-hairline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-hairline">
          {VALUES.map(([title, desc], i) => (
            <div key={title} className="py-10 sm:px-6 first:sm:pl-0 lg:first:pl-0 lg:last:pr-0">
              <span className="font-mono text-[11px] text-inkmuted block mb-2.5">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="font-display text-2xl mb-1">{t(title)}</h3>
              <p className="text-xs text-inkmuted">{t(desc)}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
