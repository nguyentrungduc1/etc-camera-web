# Thay đổi

## 0.1.1 — 27/11/2026

- Sửa lỗi `The database connection is closing` khi tạo đợt hoặc lưu ảnh: tự mở lại kết nối, gộp các lượt mở đồng thời, xử lý đóng bất ngờ/versionchange và giới hạn thời gian chờ.
- Chỉ thử lại thao tác khi mất kết nối hoặc transaction đã hủy; giữ nguyên kiểm tra ID trùng, quota và quy tắc nghiệp vụ. Không xoá/migrate lại cơ sở dữ liệu.
- Ghi ảnh JPEG bằng ArrayBuffer để tránh lỗi chuẩn bị Blob trên WebKit. Đọc tương thích ảnh Blob cũ, giữ nguyên byte ảnh, kích thước và định dạng xuất.
- Tránh tạo đợt trùng khi bấm nhiều lần hoặc thử lại sau kết quả lưu không rõ; giữ ảnh đang chụp để thử lưu lại khi lỗi, không bắt chụp lại.
- Giảm đọc dữ liệu sau khi ghi thành công, giải phóng canvas sau lưu; cập nhật trạng thái giao diện từ kết quả transaction đã hoàn tất.
- Thông báo nổi không chặn thao tác lên nút chụp hoặc nút thử lưu lại trên màn hình nhỏ.
- Thêm tài nguyên có phiên bản và cập nhật cache an toàn; link `?v=0.1.1` nhận bản sửa ngay mà không xoá dữ liệu trình duyệt.
- 34 kiểm thử Node đạt tại máy. 14 ca trình duyệt WebKit/Chromium đạt tại máy (12 ca luồng chính, 2 ca nâng cấp cache); CI chạy lại toàn bộ trước khi triển khai.

Kiểm thử trình duyệt sử dụng engine trên Windows và ảnh/camera mô phỏng có nhãn kiểm thử. Chưa xác nhận bản sửa trên phần cứng iPhone thật hoặc bảng chia sẻ Apple Photos.
