import { logout } from '../admin/auth';

/**
 * Admin session helpers.
 *
 * The real session is an httpOnly cookie, so JavaScript cannot see it and the only way to know
 * whether it is valid is to ask the server. That request is always time-boxed so an unreachable
 * backend can never leave the UI waiting.
 */
export const SESSION_TIMEOUT_MS = 3000;

/** Never throws, never hangs: resolves within SESSION_TIMEOUT_MS. */
export const checkSession = async (): Promise<boolean> => {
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
  await Promise.race([logout(), new Promise<void>((r) => window.setTimeout(r, SESSION_TIMEOUT_MS))]);
};
