import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/common/ErrorBoundary';

// Manage PWA Service Worker cleanly:
// - In Vite dev / AI Studio preview: unregister stale dev SW & purge stale caches so reloads never serve stale HTML or mismatched ?v= ESM chunks.
// - In production builds: register /sw.js for offline caching, installability, and standalone execution.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
        .catch(() => {});

      if ('caches' in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((key) => key.includes('opportunity-ghana') || key.includes('workbox'))
                .map((key) => caches.delete(key))
            )
          )
          .catch(() => {});
      }
      return;
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.info('[Opportunity Ghana PWA] Service worker active:', registration.scope);
        registration.update().catch(() => {});
      })
      .catch(() => {
        // Fallback to VitePWA virtual register if direct /sw.js fails
        try {
          registerSW({
            immediate: true,
            onRegistered(reg) {
              console.info('[Opportunity Ghana PWA] Virtual SW registered:', reg?.scope);
            },
            onRegisterError(err) {
              console.warn('[Opportunity Ghana PWA] SW registration error:', err);
            }
          });
        } catch (e) {
          console.warn('[Opportunity Ghana PWA] Fallback SW registration skipped:', e);
        }
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary variant="app">
    <App />
  </ErrorBoundary>
);
