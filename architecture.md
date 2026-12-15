# Kiến trúc — Hàn Phong AI Fashion Studio

## Sản phẩm
Web app React + TypeScript + Vite chạy client-side. Người dùng tự nhập Gemini API key; trình duyệt lưu key trong `localStorage`, gọi trực tiếp Gemini REST API qua HTTPS và không gửi key/ảnh qua server của ứng dụng. App không có database/backend. API key cần được dùng như bí mật cá nhân: chỉ nhập trên thiết bị tin cậy và có thể xóa bất kỳ lúc nào.

## Luồng tạo ảnh
Một ảnh khuôn mặt + nhiều ảnh trang phục/phụ kiện + một tư thế được chọn tạo ra một kết quả riêng. Người dùng chọn nhiều biến thể pose để chạy một batch tối đa 6 ảnh, tuần tự nhằm giảm áp lực quota. Mỗi request gửi ảnh khuôn mặt, tối đa 6 ảnh đồ và một ảnh pose cùng prompt đến một Gemini image model; kết quả chỉ giữ trong phiên hiện tại và có thể tải về. Không lưu ảnh tải lên trong localStorage hay trên máy chủ.

## Bộ pose và quyền sử dụng
PoseAtlas cung cấp manifest và thumbnail từ site chính thức `https://hruiccc.github.io/RuiC-PoseAtlas/`; ảnh gốc chỉ được tải cho pose được chọn. Không đóng gói/redistribute ảnh của bộ dữ liệu trong repository. UI ghi nguồn RuiC PoseAtlas và POSE-DB-01, dẫn liên kết đến trang nguồn, tránh các pose đôi gợi dục; bộ chọn mặc định chỉ hiển thị nhóm Standard và Upper body thích hợp cho lookbook thời trang.

## Gemini API và nguồn tham khảo
`src/gemini.ts` dùng Gemini Interactions API qua `POST https://generativelanguage.googleapis.com/v1beta/interactions`; người dùng tự cung cấp API key và trình duyệt gửi ảnh trực tiếp đến Google. Tham khảo tài liệu Google: [Image generation](https://ai.google.dev/gemini-api/docs/image-generation) và [Interactions API](https://ai.google.dev/api/interactions-api). Các mã model khả dụng được khai báo trong ứng dụng; quota, giá và quyền truy cập phụ thuộc tài khoản Google AI của người dùng.

PoseAtlas: [trang dữ liệu chính thức](https://hruiccc.github.io/RuiC-PoseAtlas/) và [repository](https://github.com/hruiccc/RuiC-PoseAtlas). Mã nguồn dự án theo MIT; ảnh/metadata PoseAtlas có điều khoản riêng, không đóng gói hay phân phối lại trong app.

## Thiết kế
Tham chiếu hình demo: studio thời trang editorial nền xanh-đen, tương phản cao, ảnh chân dung thẻ dọc, điểm nhấn cyan. Hướng đã chọn: fashion-tech editorial — ít chrome, phân cấp chữ rõ, bảng màu ink navy `#0D111B`, slate `#171D2A`, ivory `#F3F0E8`, và ice cyan `#74D7F2`.

- Nguyên tắc: giữ tiêu điểm vào ảnh tham chiếu; chia thao tác thành các bước dễ rà soát; phân biệt rõ ảnh nhập, pose và ảnh AI đã tạo; responsive không làm mất các thao tác chính.
- Bố cục: khu vực studio rộng, cấu hình theo chiều dọc bên trái/trung tâm và bảng kết quả bên phải; pose gallery dạng các thẻ chân dung có thể chọn nhiều, tải thêm theo trang.
- Dấu hiệu nhận diện: nhãn số bước typography nhỏ, dải cyan mảnh đánh dấu trạng thái, ảnh preview khung giấy ảnh.
- Tương tác: chọn ảnh/pose cập nhật preview tức thời; trạng thái upload rõ ràng; chạy batch tuần tự có trạng thái cho từng pose; tải kết quả độc lập.
- Chuyển động: chuyển cảnh ngắn 160–220ms, focus rõ; không dùng animation gây xao nhãng.
- Typography: sans hệ thống sạch cho điều khiển, serif dự phòng Georgia cho tiêu đề lớn, mono cho model/ID/metadata.
- Brand: Hàn Phong AI — trợ lý dựng concept lookbook từ chính khuôn mặt, trang phục và tư thế tham chiếu; tinh tế, thực dụng, sáng tạo.
- Giọng điệu: ngắn gọn, hữu ích, ưu tiên mô tả chính xác thay vì khẩu hiệu chung.

## Tích hợp Ai studio
Website có navigation cấp ứng dụng với hai tab: Hàn Phong AI Fashion và **Ai studio**. Ai studio được đặt trong `src/ai-studio/`, giữ app/state/components/concepts gốc và các tab nội bộ Studio, Phân tích, Thay tóc, Tách đồ, Xóa, Nâng cấp và Editor. Hash `#ai-studio` là deep-link client-side để mở thẳng tab này; route manifest vẫn chỉ có route `/` vì đây là một tab trong SPA, không phải tài liệu HTML riêng.

Ai studio không mang theo `server.ts`, Express, dotenv hay `@google/genai`. `src/ai-studio/services/geminiService.ts` là adapter trình duyệt: text dùng Gemini `generateContent`, các tác vụ ảnh dùng Interactions API, và mọi request đọc `han-phong-ai-gemini-key` lúc thực thi để dùng chung key với `src/gemini.ts`. Lỗi 401/403/429 được chuẩn hóa ở adapter; ảnh/kết quả chỉ giữ trong memory của phiên.

Tailwind utility được biên dịch riêng cho `src/ai-studio/**/*.{ts,tsx}` với preflight tắt để không reset CSS editorial của Hàn Phong AI. Các quy tắc icon/animation của Ai studio được scope dưới `.ai-studio-host`; CSS hiện hữu của Hàn Phong AI vẫn nằm trong `src/styles.css`.

## Công nghệ
React 19, TypeScript, Vite, lucide-react, Tailwind CSS utility build; không server, DB, proxy, auth hay analytics. Mọi URL tương đối để tương thích Preview. `public/manus-routes.json` khai báo route nguồn. `src/gemini.ts` và `src/ai-studio/services/geminiService.ts` cô lập gọi API; `src/pose-atlas.ts` nạp manifest chính thức; `src/App.tsx` quản lý navigation/state cấp app; `src/styles.css` và `src/ai-studio/tailwind.css` quản lý giao diện.
