import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { CURRENCY_OPTIONS, useCurrency } from '../context/CurrencyContext';
import { useLanguage } from '../context/LanguageContext';
import { LOCALES } from '../i18n';
import type { Locale } from '../i18n';

export const Navbar: React.FC = () => {
  const { activePage, navigateTo, cartCount, setIsCartOpen, searchQuery, setSearchQuery } = useShop();
  const { t, language, setLanguage } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const currencyRef = useRef<HTMLDivElement>(null);

  const navItems = [
    { label: t('nav.home'), page: 'home' as const },
    { label: t('nav.shop'), page: 'shop' as const },
    { label: t('nav.builder'), page: 'builder' as const },
    { label: t('nav.journal'), page: 'lookbook' as const },
  ];

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (currencyRef.current && !currencyRef.current.contains(event.target as Node)) setCurrencyOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    navigateTo('shop');
    setSearchOpen(false);
  };

  const iconBtn = 'w-10 h-10 grid place-items-center text-cobalt hover:bg-stonewarm transition-colors';

  return (
    <header className="sticky top-0 z-50 bg-paper/95 backdrop-blur-sm border-b border-hairline">
      <div className="bg-cobalt text-paper font-mono text-[11px] uppercase tracking-[0.14em] h-9 px-4 flex items-center justify-center text-center">
        {t('common.announcement')}
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 sm:h-20 flex items-center justify-between gap-4">
          <button onClick={() => navigateTo('home')} className="shrink-0 flex items-center gap-3 text-left" aria-label="Pishneefo 2049 home">
            <img src="/assets/pishneefo-2049-logo.jpeg" alt="" className="w-10 h-10 object-cover border border-cobalt/15" />
            <span className="leading-none">
              <span className="block font-display text-2xl sm:text-[26px] tracking-tight text-cobalt">Pishneefo 2049</span>
              <span className="hidden sm:block mt-0.5 font-mono text-[9px] tracking-[0.16em] uppercase text-inkmuted">{t('common.brandSubtitle')}</span>
            </span>
          </button>

          <nav className="hidden xl:flex items-center gap-7 text-[13px] tracking-wide" aria-label="Main navigation">
            {navItems.map((item) => (
              <button key={item.page} onClick={() => navigateTo(item.page)} className={`pb-0.5 border-b-2 transition-colors ${activePage === item.page ? 'text-cobalt font-medium border-sunbrand' : 'text-inkmuted border-transparent hover:text-cobalt'}`}>
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            <div className="relative">
              <button onClick={() => setSearchOpen((v) => !v)} className={iconBtn} aria-label={t('common.searchButton')}>
                <Search className="w-[18px] h-[18px]" strokeWidth={1.6} />
              </button>
              {searchOpen && (
                <form onSubmit={handleSearch} className="absolute right-0 top-12 w-[310px] bg-paper border border-hairline p-3 flex gap-2">
                  <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} autoFocus placeholder={t('common.searchPlaceholder')} className="min-w-0 flex-1 border border-hairline bg-paper px-3 py-2.5 text-sm outline-none focus:border-cobalt" />
                  <button className="bg-cobalt text-paper px-4 font-mono text-[11px] uppercase tracking-[0.14em] hover:bg-cobalt-deep">{t('common.searchButton')}</button>
                </form>
              )}
            </div>

            <div className="relative">
              <label htmlFor="language-select" className="sr-only">{t('common.chooseLanguage')}</label>
              <select
                id="language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as Locale)}
                className="appearance-none rounded-none bg-transparent border border-hairline hover:border-cobalt text-cobalt font-mono text-xs uppercase h-9 pl-2.5 pr-6 cursor-pointer focus:outline-none focus:border-cobalt transition-colors"
              >
                {LOCALES.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}
              </select>
              <ChevronDown className="w-3 h-3 text-cobalt pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            <div ref={currencyRef} className="relative">
              <button onClick={() => setCurrencyOpen((v) => !v)} className="h-9 px-2.5 flex items-center gap-1.5 border border-hairline hover:border-cobalt/50 text-cobalt font-mono text-xs transition-colors" aria-label={t('common.chooseCurrency')}>
                <span>{currency}</span>
                <ChevronDown className={`w-3 h-3 transition-transform ${currencyOpen ? 'rotate-180' : ''}`} />
              </button>
              {currencyOpen && (
                <div className="absolute right-0 top-11 w-56 bg-paper border border-hairline p-2">
                  <div className="px-3 py-2 mono-label text-[10px] text-inkmuted">{t('common.paymentCurrency')}</div>
                  {CURRENCY_OPTIONS.map((item) => (
                    <button key={item.code} onClick={() => { setCurrency(item.code); setCurrencyOpen(false); }} className={`w-full px-3 py-2.5 flex items-center justify-between text-sm ${currency === item.code ? 'bg-stonewarm text-cobalt font-medium' : 'text-inkmuted hover:bg-stonewarm'}`}>
                      <span>{item.label}</span><span className="font-mono text-xs">{item.symbol} {item.code}</span>
                    </button>
                  ))}
                  <p className="px-3 pt-2 pb-1 text-[10px] leading-4 text-inkmuted/70">{t('common.fxNote')}</p>
                </div>
              )}
            </div>

            <button onClick={() => navigateTo('faqs')} className={`hidden lg:grid ${iconBtn}`} aria-label={t('account.label')}>
              <UserRound className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>

            <button onClick={() => setIsCartOpen(true)} className={`${iconBtn} w-auto px-2 gap-1.5 flex items-center`} aria-label={t('cart.title')}>
              <ShoppingBag className="w-[18px] h-[18px]" strokeWidth={1.6} />
              <span className="font-mono text-[11px] font-medium">{cartCount}</span>
            </button>

            <button onClick={() => setMobileMenuOpen((v) => !v)} className={`xl:hidden ${iconBtn}`} aria-label={t('common.menu')}>
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="xl:hidden bg-paper border-t border-hairline px-4 pb-5">
          <div className="py-2">
            {navItems.map((item) => (
              <button key={item.page} onClick={() => { navigateTo(item.page); setMobileMenuOpen(false); }} className={`block w-full text-left py-3.5 border-b border-hairline text-sm ${activePage === item.page ? 'text-cobalt font-medium' : 'text-inkmuted'}`}>{item.label}</button>
            ))}
          </div>
          <div className="pt-3">
            <div className="mono-label text-[10px] text-inkmuted mb-2">{t('common.chooseLanguage')}</div>
            <div className="grid grid-cols-4 gap-2 mb-4">
              {LOCALES.map((code) => (
                <button key={code} onClick={() => setLanguage(code)} className={`border px-3 py-2.5 text-center font-mono text-xs uppercase ${language === code ? 'border-cobalt bg-stonewarm text-cobalt' : 'border-hairline text-inkmuted'}`}>{code}</button>
              ))}
            </div>
            <div className="mono-label text-[10px] text-inkmuted mb-2">{t('common.paymentCurrency')}</div>
            <div className="grid grid-cols-2 gap-2">
              {CURRENCY_OPTIONS.map((item) => (
                <button key={item.code} onClick={() => setCurrency(item.code)} className={`border px-3 py-2.5 text-left font-mono text-xs ${currency === item.code ? 'border-cobalt bg-stonewarm text-cobalt' : 'border-hairline text-inkmuted'}`}>{item.symbol} {item.code}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
