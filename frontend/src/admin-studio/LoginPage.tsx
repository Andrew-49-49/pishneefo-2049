import React, { useState } from 'react';
import { api, ApiError } from '../admin/api';
import { useLanguage } from '../context/LanguageContext';
import { LOCALES } from '../i18n';
import type { Locale } from '../i18n';
import { useRedirectIfAuthed } from './AdminGate';
import { ADMIN_HOME, goTo } from './nav';
import { DEMO_EMAIL, DEMO_PASSWORD, tryDemoLogin } from './session';
import { Emblem, fieldCls, labelCls } from './ui';

if (import.meta.env.DEV) console.info('[admin] dev demo login:', DEMO_EMAIL, '/', DEMO_PASSWORD);

const mono = 'font-mono text-[11px] uppercase tracking-[0.14em]';

export const LoginPage: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  useRedirectIfAuthed();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) { setError(t('adminLogin.errorRequired')); return; }
    if (tryDemoLogin(email, password)) { goTo(ADMIN_HOME); return; }
    setBusy(true);
    try {
      // The backend identifies accounts by `username`; the email is sent as that field.
      await api.auth.login(email.trim(), password);
      goTo(ADMIN_HOME);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(status === 0 ? t('adminLogin.errorNetwork') : status === 404 ? t('adminLogin.errorNoAccount') : t('adminLogin.errorInvalid'));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-paper text-cobalt font-sans selection:bg-skybrand/60">
      {/* Visual panel */}
      <aside className="hidden lg:flex lg:col-span-6 relative bg-cobalt border-r border-hairline text-white flex-col justify-between p-12 overflow-hidden">
        <img src="/assets/bracelet-box.jpg" alt="" className="absolute inset-0 w-full h-full object-cover opacity-55" />
        <div className="absolute inset-0 bg-cobalt-deep/50" />
        <div className="relative flex items-center gap-3">
          <Emblem className="w-10 h-10" />
          <div className="leading-none"><span className="block font-serif text-2xl">Pishneefo 2049</span><span className={`block ${mono} text-[9px] tracking-[0.16em] text-white/70 mt-1`}>{t('adminLogin.studio')}</span></div>
        </div>
        <div className="relative max-w-md">
          <span className="block w-2 h-2 bg-sunbrand mb-5" />
          <h2 className="font-serif text-5xl leading-[1.05]">{t('adminLogin.panelHeadline')}</h2>
          <p className="mt-5 text-sm leading-7 text-white/80">{t('adminLogin.panelText')}</p>
          <ul className={`mt-6 ${mono} text-[10px] text-white/70 space-y-2`}>
            {(['panelRow1', 'panelRow2', 'panelRow3'] as const).map((k) => <li key={k}>— {t(`adminLogin.${k}`)}</li>)}
          </ul>
          <div className={`mt-10 pt-4 border-t border-white/25 flex justify-between ${mono} text-[10px] text-white/70`}><span>{t('adminLogin.estLine')}</span><span>{t('adminLogin.version')}</span></div>
        </div>
      </aside>

      {/* Sign-in panel */}
      <main className="lg:col-span-6 flex flex-col justify-between min-h-screen">
        <div className="flex items-center justify-between px-6 sm:px-10 py-5">
          <a href="/" className={`${mono} text-inkmuted hover:text-cobalt transition-colors`}>{t('adminLogin.backLink')}</a>
          <div>
            <label htmlFor="login-lang" className="sr-only">{t('adminLogin.language')}</label>
            <select id="login-lang" value={language} onChange={(e) => setLanguage(e.target.value as Locale)} className="rounded-none bg-paper border border-hairline hover:border-cobalt text-cobalt font-mono text-xs uppercase h-9 px-2.5 cursor-pointer focus:outline-none focus:border-cobalt">
              {LOCALES.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
          </div>
        </div>

        <form onSubmit={submit} noValidate className="w-full max-w-sm mx-auto px-6 py-10">
          <div className="lg:hidden flex items-center gap-3 mb-8 pb-6 border-b border-hairline">
            <Emblem />
            <div className="leading-none"><span className="block font-serif text-xl">Pishneefo 2049</span><span className={`block ${mono} text-[9px] text-inkmuted mt-0.5`}>{t('adminLogin.studio')}</span></div>
          </div>
          <div className={`${labelCls} flex items-center gap-2.5`}><span className="w-2 h-2 bg-sunbrand inline-block" />{t('adminLogin.eyebrow')}</div>
          <h1 className="font-serif text-4xl sm:text-5xl leading-[1.05] mt-4">{t('adminLogin.title')}</h1>
          <p className="mt-3 text-sm leading-6 text-inkmuted">{t('adminLogin.subtitle')}</p>

          {error && <div role="alert" className="mt-6 border border-red-700/40 bg-red-50 text-red-900 px-3.5 py-3 text-xs leading-5">{error}</div>}

          <div className="mt-8">
            <label htmlFor="admin-email" className={`${labelCls} mb-1.5`}>{t('adminLogin.emailLabel')}</label>
            <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('adminLogin.emailPlaceholder')} className={fieldCls} />
          </div>
          <div className="mt-5">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="admin-password" className={labelCls}>{t('adminLogin.passwordLabel')}</label>
              <button type="button" onClick={() => setRecovery(true)} className={`${mono} text-[10px] text-cobalt underline underline-offset-4`}>{t('adminLogin.forgot')}</button>
            </div>
            <div className="relative">
              <input id="admin-password" type={reveal ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldCls} pr-16`} />
              <button type="button" aria-pressed={reveal} onClick={() => setReveal((v) => !v)} className={`absolute right-3 top-1/2 -translate-y-1/2 ${mono} text-[10px] text-inkmuted hover:text-cobalt`}>{reveal ? t('adminLogin.hide') : t('adminLogin.show')}</button>
            </div>
          </div>

          <label className="mt-5 flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="peer sr-only" />
            <span className="w-4 h-4 border border-hairline bg-paper grid place-items-center peer-checked:border-cobalt peer-checked:bg-cobalt peer-focus-visible:ring-2 peer-focus-visible:ring-sunbrand" aria-hidden="true">
              {keep && <svg viewBox="0 0 12 12" className="w-2.5 h-2.5"><path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="#FAF8F4" strokeWidth="1.6" /></svg>}
            </span>
            <span className="text-xs text-cobalt">{t('adminLogin.keepSigned')}</span>
          </label>

          {import.meta.env.DEV && (
            <p className="mt-5 border border-dashed border-hairline px-3 py-2.5 font-mono text-[10px] leading-relaxed text-inkmuted">
              DEV ONLY — demo sign-in: <span className="text-cobalt">{DEMO_EMAIL}</span> / <span className="text-cobalt">{DEMO_PASSWORD}</span>
            </p>
          )}

          <button type="submit" disabled={busy} className="mt-7 w-full bg-cobalt hover:bg-cobalt-deep disabled:opacity-60 text-paper py-3.5 font-mono text-xs uppercase tracking-[0.14em] transition-colors">
            {busy ? t('adminLogin.submitting') : t('adminLogin.submit')}
          </button>
        </form>

        <div className={`border-t border-hairline px-6 sm:px-10 py-4 flex flex-col sm:flex-row justify-between gap-1 ${mono} text-[10px] text-inkmuted`}>
          <span>{t('adminLogin.footerNotice')}</span><span>{t('adminLogin.copyright')}</span>
        </div>
      </main>

      {recovery && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-cobalt-deep/40" onClick={() => setRecovery(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="rec-title" onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-paper border border-hairline p-7">
            <span className={`${labelCls} flex items-center gap-2.5`}><span className="w-2 h-2 bg-sunbrand inline-block" />{t('adminLogin.eyebrow')}</span>
            <h2 id="rec-title" className="font-serif text-3xl mt-3">{t('adminLogin.recoveryTitle')}</h2>
            <p className="mt-3 text-sm leading-6 text-inkmuted">{t('adminLogin.recoveryText')}</p>
            <button type="button" autoFocus onClick={() => setRecovery(false)} className="mt-6 border border-cobalt text-cobalt hover:bg-sunbrand px-5 py-3 font-mono text-xs uppercase tracking-[0.14em] transition-colors">{t('adminLogin.recoveryClose')}</button>
          </div>
        </div>
      )}
    </div>
  );
};
