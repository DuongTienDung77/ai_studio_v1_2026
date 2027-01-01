import React, { useCallback, useEffect, useRef, useState } from "react";

/**
 * Màn Chào Xuân 2027 — dùng nguyên trang "Cổng Xuân Đinh Mùi" (12 con giáp)
 * bản fork đặt tại /tet/index.html (cùng nguồn gốc với trang trình diễn gốc).
 *
 * Luồng:
 *  1. Vào web → iframe fullscreen chạy trang Cổng Xuân (tiếng Việt mặc định).
 *  2. Bấm "Mở cổng đón xuân" → cổng mở → hành trình 12 con giáp → lễ dâng ngọc.
 *  3. Khi lời chúc hiện (tin nhắn "tet:greeting") → hiện nút VÀO WEB.
 *     Bấm bao lì xì "Vào web" trong trang (tin nhắn "tet:enter") → vào app ngay.
 *  4. Nút "Bỏ qua" luôn sẵn ở góc trái trên để vào app không chờ.
 */

const TET_URL = "/tet/index.html";
// Mạng lưới dự phòng: nếu iframe không gửi được tin nhắn, vẫn hiện nút sau 45s.
const FALLBACK_MS = 45_000;

const CSS = `
.tet-intro {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  background: #98100e;
}
.tet-intro iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  display: block;
}
.tet-skip {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  left: 14px;
  z-index: 3;
  appearance: none;
  cursor: pointer;
  font: 600 14px/1 "Be Vietnam Pro", system-ui, -apple-system, sans-serif;
  color: #fff7e8;
  background: rgba(24, 8, 4, 0.42);
  border: 1px solid rgba(255, 224, 160, 0.55);
  border-radius: 999px;
  padding: 9px 16px;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: transform 0.16s ease, background 0.16s ease;
}
.tet-skip:hover { transform: translateY(-1px); background: rgba(24, 8, 4, 0.6); }
.tet-enter-wrap {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  z-index: 3;
  pointer-events: none;
  animation: tet-drop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
}
.tet-enter {
  pointer-events: auto;
  appearance: none;
  cursor: pointer;
  border: 0;
  font: 800 clamp(15px, 4vw, 19px)/1 "Be Vietnam Pro", system-ui, -apple-system, sans-serif;
  letter-spacing: 0.06em;
  color: #fff9ea;
  background: linear-gradient(180deg, #e5231b 0%, #a80f0c 100%);
  padding: 13px 30px;
  border-radius: 999px;
  box-shadow:
    0 10px 26px rgba(20, 0, 0, 0.45),
    0 0 0 1.5px rgba(255, 216, 130, 0.9) inset,
    0 0 22px rgba(255, 188, 74, 0.55);
  animation: tet-pulse 1.7s ease-in-out infinite;
  transition: transform 0.16s ease;
}
.tet-enter:hover { transform: translateY(-2px) scale(1.04); }
.tet-enter:active { transform: translateY(0) scale(0.98); }
@keyframes tet-pulse {
  0%, 100% { box-shadow: 0 10px 26px rgba(20, 0, 0, 0.45), 0 0 0 1.5px rgba(255, 216, 130, 0.9) inset, 0 0 14px rgba(255, 188, 74, 0.4); }
  50% { box-shadow: 0 10px 26px rgba(20, 0, 0, 0.45), 0 0 0 1.5px rgba(255, 216, 130, 0.9) inset, 0 0 30px rgba(255, 188, 74, 0.75); }
}
@keyframes tet-drop {
  from { opacity: 0; transform: translateY(-14px); }
  to { opacity: 1; transform: translateY(0); }
}
@media (max-width: 560px) {
  .tet-skip { padding: 8px 13px; font-size: 13px; }
  .tet-enter { padding: 12px 24px; }
}
@media (prefers-reduced-motion: reduce) {
  .tet-enter, .tet-enter-wrap { animation: none; }
}
`;

type TetMessage = { source?: string; type?: string };

export default function NewYearIntro({ onEnter }: { onEnter: () => void }) {
  const [showEnter, setShowEnter] = useState(false);
  const enteredRef = useRef(false);

  const enter = useCallback(() => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    onEnter();
  }, [onEnter]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const data = event.data as TetMessage | string | null;
      if (!data || typeof data !== "object" || data.source !== "tet") return;
      if (data.type === "tet:greeting") setShowEnter(true);
      if (data.type === "tet:enter") enter();
    }
    window.addEventListener("message", onMessage);
    const fallback = window.setTimeout(() => setShowEnter(true), FALLBACK_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(fallback);
    };
  }, [enter]);

  return (
    <div className="tet-intro">
      <style>{CSS}</style>
      <iframe
        src={TET_URL}
        title="Chào Xuân 2027 · Cổng Xuân Đinh Mùi"
        allow="autoplay; fullscreen"
      />
      {!showEnter && (
        <button type="button" className="tet-skip" onClick={enter}>
          Bỏ qua ›
        </button>
      )}
      {showEnter && (
        <div className="tet-enter-wrap">
          <button type="button" className="tet-enter" onClick={enter}>
            VÀO WEB →
          </button>
        </div>
      )}
    </div>
  );
}
