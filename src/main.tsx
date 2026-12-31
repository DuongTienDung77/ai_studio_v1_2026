import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import NewYearIntro from './NewYearIntro';
import './ai-studio/tailwind.css';
import './styles.css';
import './photo-studio/photo-ai.css';
import './liquid-glass.css';

// Màn chào xuân 2027 — 12 con giáp (tiếng Việt mặc định).
// Khi vào web: trình diễn chào xuân trước, kết thúc hiện nút "VÀO WEB"
// để vào thẳng Hàn Phong AI Studio (studio.hpai.online). Có nút "Bỏ qua".
function TetGate() {
  const [entered, setEntered] = React.useState(false);
  return entered ? <App /> : <NewYearIntro onEnter={() => setEntered(true)} />;
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TetGate />
  </React.StrictMode>,
);

// PWA: đăng ký service worker chỉ ở bản production để nút "Cài app" hoạt động
// và ứng dụng mở được offline. Lỗi đăng ký không ảnh hưởng trang.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
