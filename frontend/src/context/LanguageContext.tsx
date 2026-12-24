import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LOCALES, translations } from '../i18n';
import type { Locale, TranslationSchema } from '../i18n';

const STORAGE_KEY = 'pishneefo-locale';
const DEFAULT_LOCALE: Locale = 'en';

interface LanguageContextValue {
  language: Locale;
  setLanguage: (locale: Locale) => void;
  /** Active locale's full message tree (for lists such as FAQs and articles). */
  messages: TranslationSchema;
  /** Resolve a dotted key such as `home.title`; `{name}` placeholders are filled from `vars`. Falls back to English, then to the key. */
  t: (key: string, vars?: Record<string, string | number>) => string;
  /** Data-driven labels (product category / finish / badge) → localized text. */
  tCategory: (category: string) => string;
  tMaterial: (material: string) => string;
  tBadge: (badge: string) => string;
}

const CATEGORY_KEYS: Record<string, string> = {
  All: 'all', Tropical: 'tropical', Shells: 'shells', Waves: 'waves', 'Sea Life': 'seaLife', Letters: 'letters', Symbols: 'symbols',
};
const MATERIAL_KEYS: Record<string, string> = {
  All: 'all', Gold: 'gold', Silver: 'silver', 'Mixed Metal': 'mixedMetal',
};
const BADGE_KEYS: Record<string, string> = { 'Best seller': 'bestSeller', New: 'new' };

const lookup = (source: unknown, key: string): string | undefined => {
  let node: unknown = source;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object') node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
};

const readStoredLocale = (): Locale => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) as Locale | null;
    return saved && LOCALES.includes(saved) ? saved : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((locale: Locale) => {
    setLanguageState(locale);
    try { window.localStorage.setItem(STORAGE_KEY, locale); } catch { /* storage unavailable */ }
  }, []);

  const value = useMemo<LanguageContextValue>(() => {
    const active = translations[language];
    const english = translations.en;
    const t = (key: string, vars?: Record<string, string | number>) => {
      const text = lookup(active, key) ?? lookup(english, key) ?? key;
      return vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;
    };
    const tIn = (group: 'categories' | 'finishes', map: Record<string, string>) => (raw: string) =>
      map[raw] ? t(`products.${group}.${map[raw]}`) : raw;
    const tBadge = (badge: string) => (BADGE_KEYS[badge] ? t(`products.badges.${BADGE_KEYS[badge]}`) : badge);
    return { language, setLanguage, messages: active, t, tCategory: tIn('categories', CATEGORY_KEYS), tMaterial: tIn('finishes', MATERIAL_KEYS), tBadge };
  }, [language, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
};
