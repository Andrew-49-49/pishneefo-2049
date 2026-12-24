import React, { useState } from 'react';
import { useShop } from '../context/ShopContext';
import { useLanguage } from '../context/LanguageContext';

export const Footer: React.FC = () => {
  const { navigateTo, showNotification } = useShop();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');

  const subscribe = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email) return;
    showNotification(t('footer.thanks'));
    setEmail('');
  };

  const link = 'block text-left hover:text-paper transition-colors';
  const heading = 'block mono-label text-[10px] text-sunbrand mb-4';

  return (
    <footer className="bg-cobalt text-paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-paper/15">
          <div className="md:col-span-5">
            <div className="flex items-center gap-3 mb-4">
              <img src="/assets/pishneefo-2049-logo.jpeg" alt="" className="w-9 h-9 object-cover shrink-0" />
              <div className="leading-none">
                <span className="block font-display text-2xl tracking-tight">Pishneefo 2049</span>
                <span className="block mono-label text-[9px] text-skybrand/85 mt-0.5">Since 2021</span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-paper/75 max-w-xs mb-5">{t('footer.tagline')}</p>
            <div className="flex items-center gap-4 mono-label text-skybrand">
              <a href="#instagram" onClick={(e) => e.preventDefault()} className="hover:text-paper transition-colors">Instagram</a>
              <span className="text-paper/30">/</span>
              <a href="#facebook" onClick={(e) => e.preventDefault()} className="hover:text-paper transition-colors">Facebook</a>
            </div>
          </div>

          <div className="md:col-span-3">
            <span className={heading}>{t('footer.contact')}</span>
            <ul className="space-y-2.5 text-xs text-paper/80 font-mono">
              <li>{t('footer.region')}</li>
              <li>{t('footer.hotline')}: 09xx xxx xxx</li>
              <li>hello@pishneefo2049.com</li>
            </ul>
            <div className="mt-6 space-y-2 text-xs text-paper/70">
              <button onClick={() => navigateTo('shop')} className={link}>{t('nav.shop')}</button>
              <button onClick={() => navigateTo('builder')} className={link}>{t('nav.builder')}</button>
              <button onClick={() => navigateTo('faqs')} className={link}>{t('nav.support')}</button>
            </div>
          </div>

          <div className="md:col-span-4">
            <span className={heading}>{t('footer.news')}</span>
            <p className="text-xs text-paper/75 mb-4">{t('footer.newsText')}</p>
            <form onSubmit={subscribe} className="flex border border-paper/30 focus-within:border-sunbrand transition-colors">
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required aria-label={t('footer.email')} placeholder={t('footer.email')} className="w-full bg-transparent px-3 py-2.5 text-xs text-paper placeholder:text-paper/45 focus:outline-none" />
              <button className="bg-sunbrand hover:bg-skybrand text-cobalt px-4 font-mono text-xs uppercase tracking-wider shrink-0 transition-colors" aria-label={t('footer.subscribe')}>→</button>
            </form>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono text-[11px] text-paper/55">
          <span>© 2021–2026 Pishneefo 2049</span>
          <span>{t('footer.privacy')}</span>
        </div>
      </div>
    </footer>
  );
};
