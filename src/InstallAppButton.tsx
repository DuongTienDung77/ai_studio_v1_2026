// Nút "Cài app" (PWA). Android/Chrome: beforeinstallprompt mở hộp thoại cài
// đặt thật. iOS Safari không có API đó — bấm nút sẽ mở hướng dẫn 3 bước
// "Thêm vào Màn hình chính". Nút tự ẩn khi ứng dụng đã chạy ở chế độ standalone.
import { useEffect, useState } from 'react';
import { Plus, Share2, Smartphone, X } from 'lucide-react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  return Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
}

function isIos(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent)
    // iPad trên iPadOS 13+ tự báo là Mac — nhận diện thêm qua multi-touch.
    || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
}

export default function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [showHelp, setShowHelp] = useState(false);
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    setEligible(isIos());
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || (!promptEvent && !eligible)) return null;

  async function handleClick() {
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === 'accepted') setInstalled(true);
      } catch {
        // Người dùng đóng hộp thoại — giữ nguyên nút.
      }
      setPromptEvent(null);
      return;
    }
    setShowHelp(true);
  }

  return (
    <>
      <button className="install-app-button" onClick={() => void handleClick()}>
        <Smartphone size={14} />
        <span>Cài app</span>
      </button>
      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div
            className="key-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cài ứng dụng lên màn hình chính"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-top">
              <div className="modal-icon"><Smartphone size={19} /></div>
              <button className="icon-button subtle" aria-label="Đóng" onClick={() => setShowHelp(false)}><X size={16} /></button>
            </div>
            <p className="modal-kicker">CÀI ỨNG DỤNG · IPHONE / IPAD</p>
            <h2>Thêm vào Màn hình chính</h2>
            <p className="modal-description">Trình duyệt iPhone (Safari) không có nút cài tự động — làm 3 bước sau để đặt ứng dụng Hàn Phong AI ra màn hình chính như một app riêng.</p>
            <div className="install-steps">
              <div className="install-step"><Share2 size={17} /><div><strong>1 · Mở nút Chia sẻ</strong><span>Biểu tượng hình vuông có mũi tên hướng lên, nằm trên thanh địa chỉ của Safari.</span></div></div>
              <div className="install-step"><Plus size={17} /><div><strong>2 · Chọn “Thêm vào Màn hình chính”</strong><span>Cuộn giữa danh sách chia sẻ để tìm mục này.</span></div></div>
              <div className="install-step"><Smartphone size={17} /><div><strong>3 · Bấm “Thêm”</strong><span>Biểu tượng Hàn Phong AI sẽ xuất hiện trên màn hình chính, mở như app thật.</span></div></div>
            </div>
            <p className="modal-footer-note">Trên Android (Chrome) nút “Cài app” sẽ trực tiếp mở hộp thoại cài đặt ứng dụng.</p>
          </div>
        </div>
      )}
    </>
  );
}
