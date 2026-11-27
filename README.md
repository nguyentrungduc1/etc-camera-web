# Ảnh bảo dưỡng ETC

Chụp và lưu ảnh bảo dưỡng theo trạm, khu vực, thiết bị và từng lượt **Trước – Trong – Sau**.

**[Mở ứng dụng](https://nguyentrungduc1.github.io/etc-camera-web/)**

## Sử dụng

1. Mở bằng Safari trên iPhone hoặc Chrome trên Android, cấp quyền camera và vị trí.
2. Nhập tên trạm, chọn khu vực và thêm các thiết bị thực tế.
3. Chọn giai đoạn rồi chụp lần lượt thiết bị trong khu vực.
4. Xem lại ảnh, chia sẻ JPEG hoặc xuất cả bộ ảnh dưới dạng ZIP.

Trên iPhone, chọn **Chia sẻ → Thêm vào màn hình chính** để tạo biểu tượng ứng dụng. Để lưu vào thư viện, mở ảnh rồi chọn **Chia sẻ / Lưu ảnh → Lưu hình ảnh**.

## Chức năng

- Danh mục 52 hạng mục theo khu vực; hỗ trợ nhập tên thiết bị và chọn nhiều làn.
- Lưu đợt làm việc, thiết bị và giai đoạn để tiếp tục lần sau.
- Đóng dấu trạm, thời gian, GPS, thiết bị, làn và giai đoạn trực tiếp lên ảnh.
- Giữ ảnh gốc, cho phép chụp bổ sung, lọc, chia sẻ và xoá ảnh.
- Dùng ngoại tuyến sau khi ứng dụng tải xong lần đầu.

## Dữ liệu

Ảnh và thông tin nhập lưu trong trình duyệt trên từng thiết bị, không đồng bộ lên máy chủ. Nên xuất bộ ảnh sau mỗi đợt; xoá dữ liệu trình duyệt hoặc hệ thống dọn bộ nhớ có thể làm mất dữ liệu cục bộ.

Độ phân giải camera và cách lưu vào thư viện phụ thuộc trình duyệt. Web không tự tạo album hoặc xoá các bản ảnh đã xuất vào thư viện.

## Phát triển

Yêu cầu Node.js 22 trở lên.

```sh
npm ci
npm start
```

Mở `http://127.0.0.1:4187`. Mã ứng dụng và tài nguyên nằm trong `dist/`, không cần bước build.

```sh
npm test
npm run format:check
```

[Kiểm thử trình duyệt](docs/TESTING.md) · [Changelog](CHANGELOG.md)

GitHub Actions chạy kiểm thử và triển khai Pages khi push `main`. Cấu hình tại [pages.yml](.github/workflows/pages.yml).

Font Roboto sử dụng giấy phép Apache 2.0, lưu tại [FONT_LICENSE.txt](dist/assets/FONT_LICENSE.txt).
