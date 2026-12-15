# Yêu cầu sản phẩm — Hàn Phong AI Fashion Studio

1. Giao diện có ba lựa chọn ngôn ngữ: Tiếng Việt (mặc định), English, 한국어. Lựa chọn ngôn ngữ được giữ cục bộ.
2. Người dùng có thể nhập Gemini API key, hiện/ẩn, lưu trên trình duyệt và xóa key. Ứng dụng nêu rõ key/ảnh không được gửi đến backend của app; ảnh được gửi trực tiếp đến Google Gemini khi tạo.
3. Nhập một ảnh khuôn mặt tham chiếu; xem trước và thay/xóa ảnh.
4. Nhập nhiều ảnh quần áo/phụ kiện cùng lượt, giới hạn tối đa 6 ảnh tham chiếu cho mỗi batch pose. Có xem trước và xóa riêng từng ảnh.
5. Duyệt thư viện pose RuiC PoseAtlas, tìm kiếm, lọc loại tư thế/góc nhìn, chọn nhiều pose và xem trước pose đã chọn. Bộ chọn tối đa 6 pose mỗi batch. Ảnh pose được nạp trực tiếp từ site chính thức, không đóng gói lại vào app.
6. Khi chạy, một request Gemini được gửi riêng cho mỗi pose đã chọn; cùng một face và bộ đồ được giữ xuyên suốt batch. Kết quả được hiển thị riêng, có lỗi từng pose, không mất các kết quả khác khi một request lỗi.
7. Có thể tải từng ảnh kết quả xuống. Kết quả và ảnh đầu vào không được lưu lâu dài; khi đóng/tải lại trang, kết quả có thể mất.
8. Responsive cho màn desktop và mobile. Tên thương hiệu/logo: Hàn Phong AI. Ghi tác giả Dương Tiến Dũng, điện thoại 0917 939 111 và tùy chọn mời cà phê MB Bank 0917939111.
9. Tích hợp các Gemini image model có khả năng trả ảnh; không tuyên bố đây là các model văn bản tổng quát. Không cần database, đăng nhập, backend hay analytics.
10. Website có tab cấp ứng dụng độc lập tên **Ai studio**, giữ các nhóm chức năng của app nguồn: Studio, Phân tích, Thay tóc, Tách đồ, Xóa, Nâng cấp và Editor.
11. Ai studio dùng chung Gemini API key với Hàn Phong AI Fashion qua cùng localStorage key `han-phong-ai-gemini-key`; không tạo cơ chế nhập key thứ hai và không đưa key vào source/bundle.
12. Các chức năng Ai studio gọi Gemini trực tiếp từ trình duyệt qua adapter dùng chung; không tích hợp Express server, `@google/genai`, dotenv hoặc các dependency server-only vào website static.
13. Tab Ai studio được mở bằng navigation cấp website và có hash deep-link `#ai-studio`; giao diện app nguồn vẫn responsive trên desktop/mobile và các tab nội bộ giữ state độc lập trong phiên.
