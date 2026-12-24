import { logout } from '../admin/auth';

/**
 * Admin session helpers.
 *
 * The real session is an httpOnly cookie, so JavaScript cannot see it and the only way to know
 * whether it is valid is to ask the server. That request is always time-boxed so an unreachable
 * backend can never leave the UI waiting.
 *
 * The local demo session exists ONLY in dev builds (`import.meta.env.DEV`); production bundles
 * contain no demo credentials and ignore any demo key in storage.
 */
export const DEMO_EMAIL = 'admin@pishneefo.com';
export const DEMO_PASSWORD = 'pishneefo2049';
const DEMO_KEY = 'pishneefo-admin-demo-session';
export const SESSION_TIMEOUT_MS = 3000;

export const hasDemoSession = (): boolean => {
  if (!import.meta.env.DEV) return false;
  try { return window.localStorage.getItem(DEMO_KEY) === '1'; } catch { return false; }
};

/** Returns true only for the dev demo credentials; never matches in production builds. */
export const tryDemoLogin = (email: string, password: string): boolean => {
  if (!import.meta.env.DEV) return false;
  if (email.trim().toLowerCase() !== DEMO_EMAIL || password !== DEMO_PASSWORD) return false;
  window.localStorage.setItem(DEMO_KEY, '1');
  return true;
};

/** Never throws, never hangs: resolves within SESSION_TIMEOUT_MS. */
export const checkSession = async (): Promise<boolean> => {
  if (hasDemoSession()) return true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), SESSION_TIMEOUT_MS);
  try {
    const res = await fetch('/api/auth/status', { credentials: 'same-origin', signal: controller.signal });
    if (!res.ok) return false;
    const data = (await res.json()) as { user?: unknown };
    return !!data.user;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
};

export const endSession = async (): Promise<void> => {
  try { window.localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
  await Promise.race([logout(), new Promise<void>((r) => window.setTimeout(r, SESSION_TIMEOUT_MS))]);
};
