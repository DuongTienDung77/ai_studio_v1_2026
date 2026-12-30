import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './ai-studio/tailwind.css';
import './styles.css';
import './photo-studio/photo-ai.css';
import './liquid-glass.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// PWA: đăng ký service worker chỉ ở bản production để nút "Cài app" hoạt động
// và ứng dụng mở được offline. Lỗi đăng ký không ảnh hưởng trang.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
