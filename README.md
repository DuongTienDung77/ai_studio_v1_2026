# Hàn Phong AI · Fashion Studio

Trợ lý tạo mẫu thời trang bằng AI: dựng concept lookbook từ chính **khuôn mặt**, **trang phục** và **tư thế** tham chiếu của bạn, với các mô hình tạo ảnh Gemini chạy trực tiếp trên trình duyệt.

> Tác giả: Dương Tiến Dũng · 0917 939 111 · Mời cà phê: MB Bank 0917939111

## Tính năng chính

- **Hàn Phong AI Fashion** — tải 1 ảnh khuôn mặt + tối đa 6 ảnh trang phục/phụ kiện, duyệt thư viện pose RuiC PoseAtlas (tìm kiếm, lọc góc/tư thế, chọn tối đa 6 pose/batch), chạy batch tuần tự và tải từng ảnh kết quả.
- **Ai studio** — tab riêng (`#ai-studio`) với các nhóm công cụ: Studio, Phân tích, Thay tóc, Tách đồ, Xóa, Nâng cấp và Editor (tách vật phẩm, xóa người/nền/watermark, nâng cấp ảnh, concept hậu kỳ...).
- **Đa ngôn ngữ** — Tiếng Việt (mặc định), English, 한국어; lựa chọn giữ cục bộ.
- **Bảo mật key** — người dùng tự nhập Gemini API key, lưu trong `localStorage` của trình duyệt; key và ảnh **không** đi qua backend của app, ảnh gửi thẳng đến Google Gemini.

## Kiến trúc

- React 19 + TypeScript + Vite 6, chạy 100% client-side — không backend, database, đăng nhập hay analytics.
- `src/gemini.ts` và `src/ai-studio/services/geminiService.ts` cô lập toàn bộ lượt gọi Gemini REST API (Interactions API cho tác vụ ảnh).
- `src/pose-atlas.ts` nạp manifest pose chính thức từ site RuiC PoseAtlas; ảnh pose không được đóng gói trong repo.
- Tailwind utility biên dịch riêng cho `src/ai-studio/**` (preflight tắt), CSS editorial của Hàn Phong AI nằm trong `src/styles.css`.
- Giao diện theme tối navy `#0D111B` với điểm nhấn ice cyan `#74D7F2`.

## Chạy dự án

Cần Node.js 20+ và pnpm.

```bash
pnpm install
pnpm dev        # chạy dev server tại http://localhost:3000
pnpm build      # build production (tsc -b && vite build)
pnpm preview    # xem thử bản build
pnpm typecheck  # kiểm tra TypeScript
pnpm test       # chạy unit test (vitest)
```

Sau khi mở app, bấm **Thêm Gemini API key** và dán API key của bạn (lấy tại [Google AI Studio](https://aistudio.google.com/)). Key chỉ lưu trên thiết bị của bạn.

## Giấy phép

Mã nguồn theo MIT. Ảnh/metadata pose thuộc PoseAtlas có điều khoản riêng — không đóng gói hay phân phối lại trong app.
