import React, { useMemo, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { useStorefrontData } from '../context/StorefrontContext';
import { useCurrency } from '../context/CurrencyContext';
import { CategoryType, MaterialType, PriceRangeType } from '../types';
import { useLanguage } from '../context/LanguageContext';

const categoryValues: CategoryType[] = ['All', 'Tropical', 'Shells', 'Waves', 'Sea Life', 'Letters', 'Symbols'];
const materialValues: (MaterialType | 'All')[] = ['All', 'Gold', 'Silver', 'Mixed Metal'];

export const ShopPage: React.FC = () => {
  const {
    navigateTo, addToCart, searchQuery, setSearchQuery,
    selectedCategory, setSelectedCategory, materialFilter, setMaterialFilter,
    priceFilter, setPriceFilter,
  } = useShop();
  const { t, tCategory, tMaterial, tBadge } = useLanguage();
  const { formatPrice } = useCurrency();
  const { products: CHARM_PRODUCTS } = useStorefrontData();
  const [sort, setSort] = useState<'featured' | 'low' | 'high' | 'newest'>('featured');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filtered = useMemo(() => {
    const items = CHARM_PRODUCTS.filter((product) => {
      const categoryOk = selectedCategory === 'All' || product.category === selectedCategory;
      const materialOk = materialFilter === 'All' || product.material === materialFilter;
      const query = searchQuery.trim().toLowerCase();
      const queryOk = !query || product.name.toLowerCase().includes(query) || product.description?.toLowerCase().includes(query);
      const priceOk = priceFilter === 'all'
        || (priceFilter === 'under-25' && product.price < 130000)
        || (priceFilter === '25-50' && product.price >= 130000 && product.price < 150000)
        || (priceFilter === '50-100' && product.price >= 150000 && product.price <= 170000)
        || (priceFilter === 'over-100' && product.price > 170000);
      return categoryOk && materialOk && queryOk && priceOk;
    });
    if (sort === 'low') return [...items].sort((a, b) => a.price - b.price);
    if (sort === 'high') return [...items].sort((a, b) => b.price - a.price);
    if (sort === 'newest') return [...items].sort((a, b) => Number(b.badge === 'New') - Number(a.badge === 'New'));
    return [...items].sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
  }, [CHARM_PRODUCTS, searchQuery, selectedCategory, materialFilter, priceFilter, sort]);

  const clearFilters = () => {
    setSelectedCategory('All');
    setMaterialFilter('All');
    setPriceFilter('all');
    setSearchQuery('');
  };

  const priceOptions: [PriceRangeType, string][] = [
    ['all', t('products.all')],
    ['under-25', `< ${formatPrice(130000)}`],
    ['25-50', `${formatPrice(130000)} – ${formatPrice(149000)}`],
    ['50-100', `${formatPrice(150000)} – ${formatPrice(170000)}`],
    ['over-100', `> ${formatPrice(170000)}`],
  ];

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (selectedCategory !== 'All') chips.push({ key: 'c', label: tCategory(selectedCategory), clear: () => setSelectedCategory('All') });
  if (materialFilter !== 'All') chips.push({ key: 'm', label: tMaterial(materialFilter), clear: () => setMaterialFilter('All') });
  if (priceFilter !== 'all') chips.push({ key: 'p', label: priceOptions.find(([v]) => v === priceFilter)![1], clear: () => setPriceFilter('all') });
  if (searchQuery.trim()) chips.push({ key: 's', label: `"${searchQuery.trim()}"`, clear: () => setSearchQuery('') });

  const subHead = 'block mono-label text-[10px] text-inkmuted mb-3';

  const sidebarBody = (
    <div className="space-y-8">
      <div className="hidden lg:flex items-center justify-between pb-4 border-b border-hairline">
        <span className="mono-label font-medium text-cobalt">{t('products.filters')}</span>
        <button onClick={clearFilters} className="font-mono text-[11px] text-inkmuted hover:text-cobalt underline underline-offset-4 transition-colors">{t('products.clear')}</button>
      </div>

      <label className="relative block border border-hairline focus-within:border-cobalt bg-paper transition-colors">
        <span className="sr-only">{t('products.search')}</span>
        <svg className="w-3.5 h-3.5 text-inkmuted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
        <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('products.search')} className="w-full bg-transparent pl-9 pr-3 py-2.5 text-xs text-cobalt placeholder:text-inkmuted/70 focus:outline-none" />
      </label>

      <div className="pt-2 border-t border-hairline">
        <span className={`${subHead} mt-4`}>{t('products.category')}</span>
        <ul className="space-y-1">
          {categoryValues.map((value) => {
            const active = selectedCategory === value;
            const count = value === 'All' ? CHARM_PRODUCTS.length : CHARM_PRODUCTS.filter((p) => p.category === value).length;
            return (
              <li key={value}>
                <button onClick={() => setSelectedCategory(value)} className={`w-full flex items-center justify-between py-1.5 pl-3 pr-1 text-xs border-l-2 transition-colors ${active ? 'border-sunbrand text-cobalt font-medium bg-stonewarm/70' : 'border-transparent text-inkmuted hover:text-cobalt hover:border-hairline'}`}>
                  <span>{tCategory(value)}</span>
                  <span className={`font-mono text-[11px] ${active ? 'text-cobalt' : 'text-inkmuted/70'}`}>{count}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pt-6 border-t border-hairline">
        <span className={subHead}>{t('products.material')}</span>
        <div className="grid grid-cols-2 gap-2">
          {materialValues.map((value) => (
            <button key={value} onClick={() => setMaterialFilter(value)} className={`py-2 px-2.5 text-left text-[11px] font-mono border transition-colors ${materialFilter === value ? 'border-cobalt bg-cobalt text-paper' : 'border-hairline bg-paper text-cobalt hover:border-cobalt'}`}>{tMaterial(value)}</button>
          ))}
        </div>
      </div>

      <div className="pt-6 border-t border-hairline">
        <span className={subHead}>{t('products.price')}</span>
        <div className="space-y-2">
          {priceOptions.map(([value, label]) => {
            const active = priceFilter === value;
            return (
              <button key={value} onClick={() => setPriceFilter(value)} className={`w-full flex items-center gap-2.5 py-1 text-left text-xs transition-colors ${active ? 'text-cobalt font-medium' : 'text-inkmuted hover:text-cobalt'}`}>
                <span className={`w-3.5 h-3.5 border flex items-center justify-center shrink-0 ${active ? 'border-cobalt' : 'border-hairline'}`}>
                  {active && <span className="w-2 h-2 bg-cobalt block" />}
                </span>
                <span className="font-mono text-[11px]">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="bg-paper text-cobalt min-h-screen">
      <section className="border-b border-hairline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <p className="eyebrow mb-4">{t('products.kicker')}</p>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <h1 className="display-heading text-5xl sm:text-6xl">{t('products.title')}</h1>
            <p className="text-sm text-inkmuted max-w-md md:text-right leading-relaxed">{t('products.subtitle')}</p>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <aside className="lg:col-span-3 lg:border-r border-hairline lg:pr-8 py-8 lg:py-10">
            <div className="flex lg:hidden items-center justify-between pb-4 border-b border-hairline mb-4">
              <button onClick={() => setFiltersOpen((v) => !v)} className="flex items-center gap-2 mono-label text-cobalt" aria-expanded={filtersOpen}>
                <span>{t('products.filters')}</span><span>{filtersOpen ? '↑' : '↓'}</span>
              </button>
              <button onClick={clearFilters} className="font-mono text-[11px] uppercase tracking-wider text-inkmuted hover:text-cobalt underline underline-offset-4">{t('products.clear')}</button>
            </div>
            <div className={`${filtersOpen ? 'block' : 'hidden'} lg:block lg:sticky lg:top-28`}>{sidebarBody}</div>
          </aside>

          <div className="lg:col-span-9 lg:pl-8 py-6 lg:py-10">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-hairline">
              <div className="flex flex-wrap items-center gap-3">
                <span className="mono-label text-cobalt">{filtered.length} {t('products.results')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {chips.map((chip) => (
                    <button key={chip.key} onClick={chip.clear} className="inline-flex items-center gap-1.5 bg-stonewarm border border-hairline hover:border-cobalt px-2 py-0.5 font-mono text-[10px] text-cobalt transition-colors">
                      <span>{chip.label}</span><span className="text-inkmuted">×</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-inkmuted">{t('products.sort')}</span>
                <span className="relative">
                  <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="appearance-none rounded-none bg-paper border border-hairline hover:border-cobalt text-cobalt font-mono text-xs pl-3 pr-8 py-2 cursor-pointer focus:outline-none focus:border-cobalt transition-colors">
                    <option value="featured">{t('products.featured')}</option>
                    <option value="low">{t('products.lowHigh')}</option>
                    <option value="high">{t('products.highLow')}</option>
                    <option value="newest">{t('products.newest')}</option>
                  </select>
                  <svg className="w-3 h-3 text-cobalt pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-10 mt-8">
              {filtered.map((product) => (
                <article key={product.id} className="group flex flex-col">
                  <div className="relative aspect-square bg-stonewarm border border-hairline overflow-hidden mb-3">
                    <button onClick={() => navigateTo('product', product.id)} className="block w-full h-full" aria-label={product.name}>
                      <img src={product.image} alt={product.name} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    </button>
                    {product.badge && <span className="absolute top-2.5 left-2.5 bg-paper/95 text-cobalt border border-cobalt/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em]">{tBadge(product.badge)}</span>}
                    <button disabled={(product.stock ?? 0) <= 0} onClick={() => addToCart(product)} className="disabled:opacity-60 disabled:cursor-not-allowed hidden md:block absolute inset-x-0 bottom-0 bg-cobalt/95 hover:bg-cobalt-deep text-paper py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] translate-y-full group-hover:translate-y-0 focus:translate-y-0 transition-transform duration-200">+ {t('products.add')}</button>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-inkmuted">{tMaterial(product.material)}</span>
                  <button onClick={() => navigateTo('product', product.id)} className="text-left text-[13.5px] font-medium leading-snug mt-0.5 hover:text-inkmuted">{product.name}</button>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="font-mono text-xs font-medium">{formatPrice(product.price)}{product.originalPrice && <span className="text-inkmuted/60 line-through text-[11px] ml-2 font-normal">{formatPrice(product.originalPrice)}</span>}</div>
                    <button disabled={(product.stock ?? 0) <= 0} onClick={() => addToCart(product)} className="disabled:opacity-50 disabled:cursor-not-allowed font-mono text-[10px] uppercase tracking-[0.12em] border-b border-sunbrand hover:border-cobalt pb-0.5 transition-colors">{t('products.add')}</button>
                  </div>
                </article>
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="py-20 text-center border border-dashed border-hairline mt-8">
                <p className="font-display text-3xl mb-2">{t('products.empty')}</p>
                <button onClick={clearFilters} className="mt-3 border border-cobalt hover:bg-cobalt hover:text-paper px-5 py-2.5 font-mono text-xs uppercase tracking-[0.14em] transition-colors">{t('products.clear')}</button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
