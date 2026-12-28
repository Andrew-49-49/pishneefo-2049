import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchStorefront, StorefrontApiError, StorefrontData } from '../services/storefrontApi';

type Status = 'loading' | 'ready' | 'error';

interface StorefrontContextValue {
  status: Status;
  error: string | null;
  data: StorefrontData | null;
  /** Re-fetch from the backend (keeps showing current data while refreshing). */
  reload: () => Promise<void>;
}

const StorefrontContext = createContext<StorefrontContextValue | undefined>(undefined);

export const StorefrontProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<StorefrontData | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const hasData = useRef(false);

  const reload = useCallback(async () => {
    if (!hasData.current) setStatus('loading');
    try {
      const next = await fetchStorefront();
      hasData.current = true;
      setData(next);
      setError(null);
      setStatus('ready');
    } catch (err) {
      // a failed background refresh keeps the last good data; only a first load surfaces the error state
      if (!hasData.current) {
        setError(err instanceof StorefrontApiError ? err.message : 'Something went wrong.');
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    void reload();
    // refetch when the tab regains focus so admin changes (stock, price, active) show up
    const onVisible = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [reload]);

  const value = useMemo(() => ({ status, error, data, reload }), [status, error, data, reload]);
  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
};

export const useStorefront = () => {
  const ctx = useContext(StorefrontContext);
  if (!ctx) throw new Error('useStorefront must be used within StorefrontProvider');
  return ctx;
};

/** Convenience accessors; arrays are empty until the first successful load. */
export const useStorefrontData = () => {
  const { data } = useStorefront();
  return {
    products: data?.products ?? [],
    journal: data?.journal ?? [],
    faq: data?.faq ?? [],
    about: data?.about ?? null,
    settings: data?.settings ?? null,
  };
};
