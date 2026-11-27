import { test, expect } from '@playwright/test';
async function startRound(page, label = 'KIỂM THỬ WEB — KHÔNG PHẢI HỒ SƠ') {
  await page.goto('./?v=0.1.1');
  await page.getByLabel('Tên trạm / nút giao').fill(label);
  await page.getByRole('button', { name: '＋ Tạo đợt làm việc', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chọn khu vực', exact: true })).toBeVisible();
}
async function addDevice(page) {
  await page.getByRole('button', { name: /^Giá long môn – Làn vào TRƯỚC/ }).click();
  await page.getByRole('button', { name: '＋ Thêm thiết bị', exact: true }).click();
  await expect(page.locator('.catalog-item')).toHaveCount(14);
  await page.getByLabel('Tên thiết bị cụ thể').fill('THIẾT BỊ KIỂM THỬ');
  await page.getByRole('button', { name: 'Không theo làn', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm thiết bị', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chụp TRƯỚC', exact: true })).toBeEnabled();
}
async function closeNextWrite(page) {
  await page.evaluate(() => {
    window.__closeNextWrite = true;
  });
}
test.beforeEach(async ({ context }) => {
  // Controlled fault injection only in tests, never shipped in dist.
  await context.addInitScript(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (this.name === 'etc-camera-web-v1' && args[1] === 'readwrite' && window.__closeNextWrite) {
        window.__closeNextWrite = false;
        this.close();
      }
      return transaction.apply(this, args);
    };
  });
});
test('tạo đợt khi kết nối bị đóng; bấm hai lần không tạo đợt trùng', async ({ page }) => {
  await page.goto('./?v=0.1.1');
  await page.getByLabel('Tên trạm / nút giao').fill('KIỂM THỬ KẾT NỐI');
  await closeNextWrite(page);
  await page.locator('#station-form').evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.getByRole('heading', { name: 'Chọn khu vực', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(page.locator('[data-action=resume]')).toHaveCount(1);
  await expect(page.getByLabel('Tên trạm / nút giao')).toHaveValue('KIỂM THỬ KẾT NỐI');
});
test('thiết bị nhập tay, giai đoạn và đợt giữ được sau reload và resume', async ({ page }) => {
  await startRound(page);
  await closeNextWrite(page);
  await addDevice(page);
  await closeNextWrite(page);
  await page.getByRole('button', { name: 'TRONG', exact: true }).click();
  await expect(page.getByRole('button', { name: 'TRONG', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await page.reload();
  await page.locator('[data-action=resume]').click();
  await page.getByRole('button', { name: /^Giá long môn – Làn vào TRƯỚC/ }).click();
  await expect(page.getByRole('button', { name: 'TRONG', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#devices')).toContainText('THIẾT BỊ KIỂM THỬ');
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await page.getByRole('button', { name: /^Giá long môn – Làn ra TRƯỚC/ }).click();
  await expect(page.getByRole('button', { name: 'TRƯỚC', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
async function syntheticCamera(context) {
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play,
      draw = CanvasRenderingContext2D.prototype.drawImage;
    Object.defineProperty(HTMLVideoElement.prototype, 'srcObject', {
      configurable: true,
      get() {
        return null;
      },
      set() {},
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'play', {
      configurable: true,
      value: function () {
        if (this.id === 'camera-video') {
          for (const [key, value] of Object.entries({
            videoWidth: 1600,
            videoHeight: 1200,
            readyState: 4,
          }))
            Object.defineProperty(this, key, { configurable: true, get: () => value });
          return Promise.resolve();
        }
        return play.call(this);
      },
    });
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (image instanceof HTMLVideoElement && image.id === 'camera-video') {
        const canvas = document.createElement('canvas');
        canvas.width = 1600;
        canvas.height = 1200;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 1600, 1200);
        ctx.font = '44px Arial';
        ctx.fillStyle = '#b00020';
        ctx.fillText('ẢNH KIỂM THỬ — KHÔNG PHẢI HỒ SƠ', 40, 180);
        return draw.call(this, canvas, ...args);
      }
      return draw.call(this, image, ...args);
    };
    const getUserMedia = async () => {
      const track = {
        stop() {},
        getCapabilities() {
          return {};
        },
      };
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    };
    // Replace the getter result as a whole to keep the test independent of
    // platform-specific native MediaDevices wrappers and video prototypes.
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
  });
}
test('chụp mô phỏng hai ảnh, phục hồi DB, lưu và xuất ZIP qua giao diện', async ({
  page,
  context,
}, testInfo) => {
  await syntheticCamera(context);
  await startRound(page);
  await addDevice(page);
  await page.getByRole('button', { name: 'Chụp TRƯỚC', exact: true }).click();
  const shutter = page.getByRole('button', { name: 'Chụp ảnh', exact: true });
  await expect(shutter).toBeEnabled();
  await closeNextWrite(page);
  await shutter.click();
  await expect(page.locator('#capture-status')).toContainText('Đã lưu 1600 × 1200');
  await expect(shutter).toBeEnabled();
  await shutter.click();
  await expect(shutter).toBeEnabled();
  await expect(page.locator('#capture-status')).toContainText('Đã lưu');
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(page.locator('#devices')).toContainText('TRƯỚC: 0/2');
  await page.locator('[data-action=gallery]').click();
  await expect(page.locator('.photo-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Chọn ảnh đang hiển thị', exact: true }).click();
  await page.getByRole('button', { name: 'Xuất bộ ảnh ZIP', exact: true }).click();
  const link = page.locator('#export-ready a');
  await expect(link).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    link.click(),
  ]);
  await download.saveAs(testInfo.outputPath('ETC_TEST_ONLY.zip'));
  await page.locator('.photo-open').first().click();
  await expect(page.locator('#photo-dialog img')).toBeVisible();
  await expect(page.locator('#photo-dialog')).toContainText('1600 × 1200');
});
test('lưu lỗi giữ nguyên ảnh đang chụp để bấm thử lại, không chụp lại', async ({
  page,
  context,
}) => {
  await syntheticCamera(context);
  await startRound(page);
  await addDevice(page);
  await page.getByRole('button', { name: 'Chụp TRƯỚC', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chụp ảnh', exact: true })).toBeEnabled();
  await page.evaluate(async () => {
    const { LocalStore } = await import('./storage.js?v=0.1.1');
    const add = LocalStore.prototype.addPhoto;
    let first = true;
    LocalStore.prototype.addPhoto = function (...args) {
      if (first) {
        first = false;
        throw new DOMException('TEST QUOTA', 'QuotaExceededError');
      }
      return add.apply(this, args);
    };
  });
  await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Thử lưu lại', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Thử lưu lại', exact: true }).click();
  await expect(page.locator('#capture-status')).toContainText('Đã lưu 1600 × 1200');
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(page.locator('#devices')).toContainText('TRƯỚC: 0/1');
});
test('JPEG 12MP và dấu 30% qua Canvas/IndexedDB thật', async ({ page }) => {
  await page.goto('./__test__/browser.html');
  await page.getByRole('button', { name: 'Chạy kiểm thử trình duyệt', exact: true }).click();
  await expect(page.locator('#result')).toContainText('ĐẠT 8/8', { timeout: 25000 });
});
test('mở lại ngoại tuyến vẫn tạo được đợt và giữ đợt trước', async ({ page, context }) => {
  await startRound(page, 'KIỂM THỬ OFFLINE');
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(page.locator('#offline-state')).toHaveText('Sẵn sàng ngoại tuyến', {
    timeout: 20000,
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Tên trạm / nút giao')).toHaveValue('KIỂM THỬ OFFLINE');
  await page.getByLabel('Tên trạm / nút giao').fill('KIỂM THỬ ĐỢT NGOẠI TUYẾN');
  await page.getByRole('button', { name: '＋ Tạo đợt làm việc', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chọn khu vực', exact: true })).toBeVisible();
});
test('link phiên bản mới vượt cache v2 mà không cần xoá dữ liệu Safari', async ({ page }) => {
  await page.goto('./__test__/browser.html');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('./legacy-sw.js', { scope: '../' });
    await navigator.serviceWorker.ready;
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'KIỂM THỬ BẢN CŨ', exact: true })).toBeVisible();
  await startRound(page, 'KIỂM THỬ NÂNG CẤP');
  await expect(page.locator('.topbar')).toContainText('Bản web 0.1.1');
});
