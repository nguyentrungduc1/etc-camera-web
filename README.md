# Ảnh bảo dưỡng ETC

Ứng dụng web chụp ảnh bằng chứng bảo dưỡng theo khu vực và từng lượt **Trước – Trong – Sau**. Dùng trên Safari iPhone hoặc Chrome Android, không cần cài IPA/APK.

**Mở ứng dụng:** https://nguyentrungduc1.github.io/etc-camera-web/

Bản sửa lưu trữ 0.1.1: https://nguyentrungduc1.github.io/etc-camera-web/?v=0.1.1

## Sử dụng

1. Mở bằng Safari, cho phép camera và vị trí.
2. Nhập trạm, chọn khu vực, thêm thiết bị và chọn làn thực tế.
3. Chọn Trước, Trong hoặc Sau; chụp lần lượt các thiết bị trong khu vực.
4. Mở kho ảnh để xem, chia sẻ JPEG hoặc xuất ZIP chứa ảnh gốc, ảnh đóng dấu và thông tin.

Trên iPhone, chọn **Chia sẻ → Thêm vào màn hình chính** để mở như ứng dụng. Muốn lưu ảnh vào thư viện: mở ảnh, chọn **Chia sẻ / Lưu ảnh → Lưu hình ảnh**.

## Chức năng

- Nhớ tên trạm, đợt làm việc, thiết bị và giai đoạn trong trình duyệt.
- Danh mục 52 hạng mục, chia theo khu vực; cho phép nhập tên thiết bị trực tiếp.
- Làn Nhật Lệ: vào 1, ra 2/3. Trạm khác: vào 1/2, ra 3/4. Đây là gợi ý hướng, không khóa làn thiết bị.
- Camera sau, bắt khung hình tại lúc bấm, JPEG ở kích thước trình duyệt cung cấp.
- GPS lấy sẵn, kèm thời điểm và độ chính xác; thiếu GPS được lưu bản nháp.
- Đóng dấu trực tiếp lên pixel, nền đen độ đục 30%; không đóng dòng làn khi không theo làn.
- Giữ cả ảnh gốc và ảnh đóng dấu, không ghi đè khi chụp bổ sung.
- Lọc, chọn, xuất và xoá ảnh cục bộ; mở ngoại tuyến sau lần tải đầu tiên thành công.

## Lưu trữ và giới hạn

Ứng dụng không upload ảnh, GPS hoặc tên trạm nhập lên máy chủ. Dữ liệu lưu bằng IndexedDB trên trình duyệt của từng thiết bị. Trang web chỉ phát mã ứng dụng, danh mục, font và logo; GitHub có thể ghi nhật ký truy cập hosting theo chính sách của họ.

Hãy xuất bộ ảnh sau mỗi đợt. Xoá dữ liệu Safari, chế độ riêng tư hoặc việc hệ thống thu hồi dung lượng có thể làm mất dữ liệu cục bộ. Safari và biểu tượng Home Screen có thể không dùng chung dữ liệu tùy phiên bản iOS.

Web không tự tạo album hoặc xoá các bản đã xuất vào thư viện iPhone. Độ phân giải camera do trình duyệt quyết định, không cam kết bằng độ phân giải cảm biến tối đa. **Camera/GPS và lưu ảnh trên iPhone thật chưa được kiểm chứng.**

## Phát triển

Node.js 22 trở lên:

```sh
npm ci
npm test
npx playwright install webkit chromium
npm run test:browser
npm start
```

Mở `http://127.0.0.1:4187`. Bản phát hành nằm trong `dist/`, không cần bước build. Mọi tài nguyên sử dụng đường dẫn tương đối để chạy tại `/etc-camera-web/`.

- `dist/`: giao diện, camera, GPS, đóng dấu, lưu trữ và dữ liệu danh mục.
- `test/`: kiểm thử nghiệp vụ, lưu trữ và ảnh mô phỏng có nhãn kiểm thử.
- `.github/workflows/pages.yml`: chạy kiểm thử rồi triển khai GitHub Pages khi push `main` hoặc chạy thủ công.

Browser harness chỉ có trên server phát triển tại `/__test__/browser.html`, không nằm trong bản phát hành. Các bài kiểm thử WebKit/Chromium dùng viewport điện thoại và ảnh mô phỏng có nhãn kiểm thử, không thay thế test camera/GPS iPhone thật.

Khi cập nhật shell, đổi phiên bản cache, các module import và entrypoint đồng bộ. Script/CSS có phiên bản để vượt shell cũ; điều hướng ưu tiên mạng, có cache dự phòng khi offline. Không tự reload tab đang giữ ảnh chưa lưu.

Giấy phép font Roboto được giữ tại `dist/assets/FONT_LICENSE.txt`.
