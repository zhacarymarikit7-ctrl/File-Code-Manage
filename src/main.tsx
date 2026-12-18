import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { repairCorruptedLocalStorage } from './utils/workspaceRecovery.ts';
import './index.css';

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
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
