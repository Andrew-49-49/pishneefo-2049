import React, { createContext, useContext, useMemo, useState } from 'react';
import { useStorefront } from './StorefrontContext';
import type { RateOption } from '../services/storefrontApi';

export type CurrencyCode = string;
export type CurrencyOption = RateOption;

/** Only used before the first backend response (the storefront is gated until then, so nothing visible depends on it). */
const BOOT_OPTIONS: CurrencyOption[] = [{ code: 'VND', label: 'Vietnamese Dong', symbol: '₫', rateFromVND: 1, decimals: 0 }];

interface CurrencyContextValue {
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  /** Supported currencies — straight from backend settings.rates */
  options: CurrencyOption[];
  formatPrice: (valueInVND: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { data } = useStorefront();
  const options = data?.settings.rates?.length ? data.settings.rates : BOOT_OPTIONS;
  const [saved, setSaved] = useState<string | null>(() => window.localStorage.getItem('pishneefo-currency'));

  const currency = options.some((o) => o.code === saved) ? saved! : (options.find((o) => o.code === 'USD') ?? options[0]).code;

  const setCurrency = (next: CurrencyCode) => {
    setSaved(next);
    window.localStorage.setItem('pishneefo-currency', next);
  };

  const value = useMemo<CurrencyContextValue>(() => ({
    currency, setCurrency, options,
    formatPrice: (valueInVND: number) => {
      const option = options.find((item) => item.code === currency) ?? options[0];
      const amount = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: option.decimals,
        maximumFractionDigits: option.decimals,
      }).format(valueInVND * option.rateFromVND);
      return `${option.symbol}${amount}`;
    },
  }), [currency, options]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within CurrencyProvider');
  return context;
};
