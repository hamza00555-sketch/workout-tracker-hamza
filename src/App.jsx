import { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext.jsx';
import { RushdSyncProvider } from './context/RushdSyncContext.jsx';
import BottomNav from './components/BottomNav.jsx';
import Onboarding from './pages/Onboarding.jsx';
import SalaryDay from './pages/SalaryDay.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Commitments from './pages/Commitments.jsx';
import Banks from './pages/Banks.jsx';
import Goals from './pages/Goals.jsx';
import Settings from './pages/Settings.jsx';
import Report from './pages/Report.jsx';
import LockScreen from './pages/LockScreen.jsx';

const NAV_PAGES = ['dashboard', 'commitments', 'banks', 'goals', 'settings'];

function AppRouter() {
  const { page, loading, locked, setPage } = useApp();

  // Navigate to Settings when ?connect=rushd is in the URL
  useEffect(() => {
    if (!loading && !locked) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('connect') === 'rushd') setPage('settings');
    }
  }, [loading, locked]);

  if (loading) return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 0,
      background: 'var(--bg)',
    }}>
      <img src="/assets/icons/app-icon.png" alt="راتبي" style={{ width: 120, height: 120, borderRadius: 28, marginBottom: 20 }} />
      <div style={{ fontSize: 28, fontWeight: 900, marginBottom: 8 }}>راتبي</div>
      <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 28 }}>تحكم في مالك، وحقق أهدافك</div>
      <div style={{ width: 48, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{
          height: '100%', background: 'var(--primary)', borderRadius: 2, width: '60%',
          animation: 'loadbar 1s ease infinite alternate',
        }} />
      </div>
      <style>{`@keyframes loadbar { from{transform:translateX(-100%)} to{transform:translateX(200%)} }`}</style>
    </div>
  );

  if (locked) return <LockScreen />;
  if (page === 'onboarding') return <Onboarding />;
  if (page === 'salaryDay') return <SalaryDay />;
  // Full-screen like SalaryDay: it is a document to read, not a tab.
  if (page === 'report') return <Report />;

  return (
    <>
      {page === 'dashboard'   && <Dashboard />}
      {page === 'commitments' && <Commitments />}
      {page === 'banks'       && <Banks />}
      {page === 'goals'       && <Goals />}
      {page === 'settings'    && <Settings />}
      {NAV_PAGES.includes(page) && <BottomNav />}
    </>
  );
}

export default function App() {
  // Always-active SW update listener — reloads as soon as new SW takes control,
  // regardless of whether the user pressed the update button or not.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const reload = () => window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', reload);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', reload);
  }, []);

  // Listening for controllerchange is not enough: a downloaded worker parked in
  // `waiting` never activates on its own, so the event never fires and the app
  // stays pinned to the old build forever. Kick the check on every launch and
  // release anything already waiting.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let cancelled = false;

    async function syncWorker() {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || cancelled) return;
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', () => {
            if (sw.state === 'installed') sw.postMessage({ type: 'SKIP_WAITING' });
          });
        });
        await reg.update();
      } catch { /* throttled or offline — the next launch tries again */ }
    }

    syncWorker();
    const onShow = () => { if (document.visibilityState === 'visible') syncWorker(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onShow); };
  }, []);

  return (
    <AppProvider>
      <RushdSyncProvider>
        <AppRouter />
      </RushdSyncProvider>
    </AppProvider>
  );
}
