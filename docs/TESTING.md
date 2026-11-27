# Kiểm thử

## Chạy tại máy

```sh
npm ci
npm test
npx playwright install webkit chromium
npm run test:browser
```

Trên Linux, cài thêm thư viện hệ thống bằng `npx playwright install --with-deps webkit chromium`.

| Bộ kiểm thử       | Phạm vi                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Node, 34 ca       | Danh mục, cấu hình làn, dữ liệu ảnh, phục hồi kết nối và lưu trữ                          |
| Playwright, 14 ca | Luồng thao tác trên WebKit và Chromium, ảnh JPEG, xuất ZIP, ngoại tuyến và cập nhật cache |

Playwright chạy server ở `http://127.0.0.1:4199/etc-camera-web/` để kiểm tra cả đường dẫn Pages. Cấu hình tại `playwright.config.mjs`; kết quả ghi vào `test-results/`.

Camera trong bài test là nguồn ảnh tổng hợp, có nhãn kiểm thử. Các kết quả này không thay thế việc kiểm tra camera, GPS và bảng chia sẻ trên iPhone thật.

## Kiểm tra ảnh thủ công

Chạy `npm start`, mở `/__test__/browser.html` và bấm **Chạy kiểm thử trình duyệt**. Trang này kiểm tra JPEG 4080 × 3060, dấu nền 30%, ảnh gốc, IndexedDB và ZIP bằng cơ sở dữ liệu riêng. Tệp trong `test/` không được đưa lên Pages.

## Khi phát hành

Giữ phiên bản của cache, entrypoint và các module import đồng bộ. Kiểm tra cả mở online, mở lại offline và cập nhật từ cache cũ. Không xoá dữ liệu trình duyệt để xử lý một lỗi cập nhật.
