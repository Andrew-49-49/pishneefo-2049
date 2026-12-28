import React, { Suspense, lazy, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ShopProvider, useShop } from './context/ShopContext';
import { LanguageProvider } from './context/LanguageContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { StorefrontProvider, useStorefront } from './context/StorefrontContext';
import { useLanguage } from './context/LanguageContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { BuilderPage } from './pages/BuilderPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { FaqsPage } from './pages/FaqsPage';
import { LookbookPage } from './pages/LookbookPage';
// โหลดแยก chunk — ลูกค้าหน้าร้านจะไม่ต้องดาวน์โหลดโค้ดหลังบ้านเลย
import { RequireAdmin } from './admin-studio/AdminGate';
const LoginPage = lazy(() => import('./admin-studio/LoginPage').then((m) => ({ default: m.LoginPage })));
const AdminStudio = lazy(() => import('./admin-studio/AdminStudio').then((m) => ({ default: m.AdminStudio })));
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })));

const MainContent: React.FC = () => {
  const { activePage, notification } = useShop();
  const { status, error, reload } = useStorefront();
  const { t } = useLanguage();
  const gate = status === 'loading' ? (
    <div role="status" aria-live="polite" className="min-h-[60vh] grid place-items-center px-4 text-center">
      <div><div className="w-10 h-10 rounded-full border-2 border-sky-200 border-t-sky-600 animate-spin mx-auto" /><p className="mt-4 text-sm text-slate-500">{t('store.loading')}</p></div>
    </div>
  ) : status === 'error' ? (
    <div role="alert" className="min-h-[60vh] grid place-items-center px-4 text-center">
      <div className="max-w-md">
        <h1 className="font-serif text-3xl text-sky-950">{t('store.errorTitle')}</h1>
        <p className="mt-3 text-sm text-slate-500">{error}</p>
        <button onClick={() => void reload()} className="mt-6 rounded-full bg-sky-600 text-white px-6 py-3 text-xs font-bold uppercase tracking-wider hover:bg-sky-700">{t('store.retry')}</button>
      </div>
    </div>
  ) : null;
  const page = activePage === 'home' ? <HomePage />
    : activePage === 'product' ? <ProductDetailPage />
    : activePage === 'builder' ? <BuilderPage />
    : activePage === 'checkout' ? <CheckoutPage />
    : activePage === 'faqs' ? <FaqsPage />
    : activePage === 'lookbook' ? <LookbookPage />
    : <ShopPage />;
  const content = gate ?? page;

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 selection:bg-sky-200 selection:text-sky-950">
      {notification && (
        <div className="fixed bottom-5 right-5 z-[70] max-w-sm rounded-2xl bg-sky-950 text-white px-4 py-3 shadow-2xl flex items-center gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 text-cyan-300" /> {notification}
        </div>
      )}
      <Navbar />
      <main className="flex-1">{content}</main>
      <CartDrawer />
      <Footer />
    </div>
  );
};

/**
 * ระบบจัดการร้านอยู่แยกจากหน้าร้านโดยสิ้นเชิง เข้าถึงได้ 2 ทาง:
 *   /admin              — ต้องตั้ง SPA fallback ที่ host ก่อน
 *   /#admin/dashboard   — ใช้ได้ทันทีบน static host ทุกเจ้า ไม่ต้องตั้งค่าอะไร
 */
const isStudioUrl = () => /^\/admin(\/login)?$/.test(window.location.pathname.replace(/\/+$/, '')) && !window.location.hash.startsWith('#admin');
const isAdminUrl = () => window.location.hash.startsWith('#admin') || /^\/admin(\/login)?$/.test(window.location.pathname.replace(/\/+$/, ''));

export default function App() {
  const [admin, setAdmin] = useState(isAdminUrl);
  const [studio, setStudio] = useState(isStudioUrl);
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    // path is state so that moving between /admin and /admin/login re-renders
    const sync = () => { setAdmin(isAdminUrl()); setStudio(isStudioUrl()); setPath(window.location.pathname); };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  if (admin) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-slate-500">
            กำลังโหลดระบบจัดการร้าน…
          </div>
        }
      >
        {!studio ? <AdminApp /> : (
          <LanguageProvider>
            {path.replace(/\/+$/, '') === '/admin/login'
              ? <LoginPage />
              : <RequireAdmin><AdminStudio /></RequireAdmin>}
          </LanguageProvider>
        )}
      </Suspense>
    );
  }

  return (
    <LanguageProvider>
      <StorefrontProvider>
        <CurrencyProvider>
          <ShopProvider>
            <MainContent />
          </ShopProvider>
        </CurrencyProvider>
      </StorefrontProvider>
    </LanguageProvider>
  );
}
