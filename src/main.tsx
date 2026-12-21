import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installCrossPlatformPolyfills } from './utils/platformCompat.ts';
import { repairCorruptedLocalStorage } from './utils/workspaceRecovery.ts';
import './index.css';

installCrossPlatformPolyfills();

function isIgnorableRuntimeMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('websocket') ||
    lower.includes('resizeobserver loop') ||
    lower.includes('[vite]') ||
    lower.includes('hmr')
  );
}

function isStorageRelatedMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('json') ||
    lower.includes('localstorage') ||
    lower.includes('indexeddb') ||
    lower.includes('quotaexceeded') ||
    lower.includes('unexpected token')
  );
}

if (typeof window !== 'undefined') {
  repairCorruptedLocalStorage();

  window.addEventListener('error', (event) => {
    const message = String(event.message || event.error?.message || '');
    if (isStorageRelatedMessage(message)) {
      repairCorruptedLocalStorage();
    }
    if (isIgnorableRuntimeMessage(message)) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
    if (isStorageRelatedMessage(message)) {
      repairCorruptedLocalStorage();
    }
    if (isIgnorableRuntimeMessage(message)) {
      event.preventDefault();
    }
  });

  if ('serviceWorker' in navigator) {
    if (import.meta.env.DEV) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            void reg.unregister();
          }
        })
        .catch(() => {});
      if ('caches' in window) {
        void caches
          .keys()
          .then((keys) => {
            for (const key of keys) {
              if (key.includes('workbox')) {
                void caches.delete(key);
              }
            }
          })
          .catch(() => {});
      }
    } else {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
      });
    }
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
