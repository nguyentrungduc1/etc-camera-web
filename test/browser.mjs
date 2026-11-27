import { LocalStore } from '../storage.js?v=0.1.1';
import { drawStamp, canvasBlob, stampLayout, thumbnail } from '../watermark.js?v=0.1.1';
import { exportBundle } from '../export.js?v=0.1.1';
const result = document.querySelector('#result'),
  checks = document.querySelector('#checks');
const check = (value, label) => {
  if (!value) throw Error(label);
  const li = document.createElement('li');
  li.textContent = `ĐẠT — ${label}`;
  checks.append(li);
};
document.querySelector('#run').addEventListener('click', async () => {
  document.querySelector('#run').disabled = true;
  checks.textContent = '';
  let store;
  try {
    const start = performance.now(),
      canvas = document.createElement('canvas');
    canvas.width = 4080;
    canvas.height = 3060;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 4080, 3060);
    ctx.fillStyle = '#a6192e';
    ctx.font = '110px Arial';
    ctx.fillText('ẢNH KIỂM THỬ — KHÔNG PHẢI HỒ SƠ', 160, 500);
    const original = await canvasBlob(canvas);
    const capturedAt = new Date().toISOString();
    const p = {
      id: crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      equipmentId: crypto.randomUUID(),
      station: 'KIỂM THỬ — KHÔNG PHẢI HỒ SƠ',
      areaId: 'gantry_in',
      phase: 'before',
      deviceName: 'THIẾT BỊ KIỂM THỬ',
      catalogCode: 'I.1.1',
      laneMode: 'none',
      lanes: [],
      gps: null,
      capturedAt,
      width: 4080,
      height: 3060,
      original,
    };
    p.stamped = await drawStamp(canvas, p);
    p.thumbnail = await thumbnail(canvas);
    check(p.stamped.type === 'image/jpeg', 'Kết quả là JPEG thật');
    const img = await createImageBitmap(p.stamped);
    check(img.width === 4080 && img.height === 3060, 'Giữ nguyên 4080 × 3060 px');
    const decoded = document.createElement('canvas');
    decoded.width = 4080;
    decoded.height = 3060;
    decoded.getContext('2d').drawImage(img, 0, 0);
    img.close();
    const l = stampLayout(ctx, p, 4080, 3060),
      probe = decoded
        .getContext('2d')
        .getImageData(Math.ceil(l.padding + 3), Math.ceil(l.top + 3), 1, 1).data;
    check(
      Math.abs(probe[0] - 179) <= 5 && Math.abs(probe[1] - 179) <= 5,
      'Nền dấu đục 30% được ghi vào pixel JPEG',
    );
    const originalBitmap = await createImageBitmap(original);
    const before = document.createElement('canvas');
    before.width = 4080;
    before.height = 3060;
    before.getContext('2d').drawImage(originalBitmap, 0, 0);
    originalBitmap.close();
    check(
      before.getContext('2d').getImageData(Math.ceil(l.padding + 3), Math.ceil(l.top + 3), 1, 1)
        .data[0] > 248,
      'Ảnh gốc giữ nguyên, không bị đóng dấu',
    );
    store = new LocalStore('etc-camera-web-browser-test-v1');
    await store.open();
    await store.createSession({
      id: p.sessionId,
      station: p.station,
      startedAt: capturedAt,
      phases: { gantry_in: 'during' },
    });
    await store.addEquipment({
      id: p.equipmentId,
      sessionId: p.sessionId,
      areaId: p.areaId,
      catalogCode: p.catalogCode,
      name: p.deviceName,
      laneMode: p.laneMode,
      lanes: [],
    });
    await store.addPhoto(p);
    store.db.close();
    store = new LocalStore('etc-camera-web-browser-test-v1');
    await store.open();
    const saved = await store.get('photos', p.id);
    check(
      saved.stamped.size === p.stamped.size && saved.original.size === p.original.size,
      'IndexedDB thật giữ được hai Blob sau khi đóng/mở kết nối',
    );
    check(saved.status === 'incomplete', 'Thiếu GPS vẫn là bản nháp');
    const zip = await exportBundle([saved]),
      link = document.querySelector('#zip-link');
    link.href = URL.createObjectURL(zip);
    link.download = 'ETC_KIEM_THU_KHONG_PHAI_HO_SO.zip';
    link.hidden = false;
    link.textContent = 'Tải ZIP kiểm thử';
    check(
      zip.size > saved.stamped.size + saved.original.size,
      'ZIP chứa ảnh gốc, ảnh đóng dấu và metadata',
    );
    await store.deleteScope(p.sessionId);
    check(
      !(await store.get('photos', p.id)) && !(await store.get('photoIndex', p.id)),
      'Xoá đợt thử nghiệm xoá cả ảnh và chỉ mục',
    );
    const preview = document.querySelector('#result-image');
    preview.src = URL.createObjectURL(p.stamped);
    preview.hidden = false;
    result.textContent = `ĐẠT 8/8 — xử lý ảnh và kiểm thử ${(performance.now() - start).toFixed(0)} ms. Nguồn ảnh canvas mô phỏng, chưa kiểm chứng iPhone thật.`;
  } catch (e) {
    result.textContent = `LỖI: ${e.message}`;
    console.error(e);
  } finally {
    store?.db.close();
    document.querySelector('#run').disabled = false;
  }
});
