/** Tiny path navigation for the admin area (the app has no router). */
export const goTo = (path: string, replace = false) => {
  if (window.location.pathname !== path) {
    window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
};
export const ADMIN_HOME = '/admin';
export const ADMIN_LOGIN = '/admin/login';
