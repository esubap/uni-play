import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/locales/i18n';
import '@/index.css';
import App from '@/App';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed or unsupported in current environment
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
