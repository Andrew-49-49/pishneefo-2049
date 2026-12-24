import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ADMIN_HOME, ADMIN_LOGIN, goTo } from './nav';
import { checkSession, endSession } from './session';

type Session = 'checking' | 'authed' | 'anon';

/** Time-boxed session check; `loading` always settles (see checkSession). */
const useSession = (): Session => {
  const [state, setState] = useState<Session>('checking');
  useEffect(() => {
    let alive = true;
    checkSession().then((ok) => { if (alive) setState(ok ? 'authed' : 'anon'); });
    return () => { alive = false; };
  }, []);
  return state;
};

const Checking: React.FC = () => {
  const { t } = useLanguage();
  return <div className="min-h-screen grid place-items-center bg-paper font-mono text-[11px] uppercase tracking-[0.14em] text-inkmuted">{t('adminLogin.checking')}</div>;
};

/** Guards /admin only: unauthenticated visitors are redirected to /admin/login. */
export const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const session = useSession();
  useEffect(() => { if (session === 'anon') goTo(ADMIN_LOGIN, true); }, [session]);
  return session === 'authed' ? <>{children}</> : <Checking />;
};

/** For the PUBLIC login page: never blocks rendering, just forwards already-signed-in staff. */
export const useRedirectIfAuthed = () => {
  useEffect(() => {
    let alive = true;
    checkSession().then((ok) => { if (alive && ok) goTo(ADMIN_HOME, true); });
    return () => { alive = false; };
  }, []);
};

export const signOut = async () => { await endSession(); goTo(ADMIN_LOGIN); };
