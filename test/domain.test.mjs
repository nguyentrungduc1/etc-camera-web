import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import 'fake-indexeddb/auto';
import {
  parseCatalog,
  stationProfile,
  catalogForArea,
  validateEquipment,
  phaseFor,
  usableGps,
  stampLines,
  photoMetadata,
  laneLabel,
} from '../dist/domain.js';
import { stampLayout, wrapLines } from '../dist/watermark.js';
import { Camera } from '../dist/camera.js';
import { LocalStore } from '../dist/storage.js';
import { crc32, makeZip, exportBundle } from '../dist/export.js';
const groups = JSON.parse(await readFile(new URL('../dist/catalog.json', import.meta.url)));
const profiles = JSON.parse(await readFile(new URL('../dist/stations.json', import.meta.url)));
const catalog = parseCatalog(groups),
  stores = [];
const fixtureSession = (id = 'round-a') => ({
  id,
  station: 'KIỂM THỬ — KHÔNG PHẢI HỒ SƠ',
  startedAt: '2026-11-27T07:00:00.000Z',
  lastArea: 'gantry_in',
  phases: { gantry_in: 'during' },
});
const fixtureEquipment = (id = 'device-a', sid = 'round-a', area = 'gantry_in') => ({
  id,
  sessionId: sid,
  areaId: area,
  catalogCode: 'I.1.1',
  name: 'THIẾT BỊ KIỂM THỬ',
  laneMode: 'none',
  lanes: [],
});
const fixturePhoto = (id = 'photo-a', eid = 'device-a', sid = 'round-a') => ({
  id,
  sessionId: sid,
  equipmentId: eid,
  station: 'KIỂM THỬ',
  areaId: 'gantry_in',
  deviceName: 'THIẾT BỊ KIỂM THỬ',
  catalogCode: 'I.1.1',
  phase: 'before',
  laneMode: 'none',
  lanes: [],
  capturedAt: '2026-11-27T07:00:00.000Z',
  gps: null,
  width: 4080,
  height: 3060,
  original: new Blob(['TEST ORIGINAL'], { type: 'image/jpeg' }),
  stamped: new Blob(['TEST STAMPED'], { type: 'image/jpeg' }),
  thumbnail: new Blob(['TEST THUMBNAIL'], { type: 'image/jpeg' }),
});
async function open() {
  const store = new LocalStore();
  await store.open();
  stores.push(store);
  return store;
}
async function ready() {
  const store = await open();
  await store.createSession(fixtureSession());
  await store.addEquipment(fixtureEquipment());
  return store;
}
afterEach(async () => {
  for (const s of stores) s.db.close();
  stores.length = 0;
  await new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase('etc-camera-web-v1');
    r.onsuccess = resolve;
    r.onerror = () => reject(r.error);
  });
});

test('52 mã duy nhất, giữ hai dòng hạng mục gộp', async () => {
  assert.equal(catalog.length, 52);
  assert.equal(new Set(catalog.map((i) => i.code)).size, 52);
  for (const c of ['I.5.1-5', 'I.6.1-2'])
    assert.equal(catalog.filter((i) => i.code === c).length, 1);
});
test('từ chối danh mục mất nhóm, trùng mã hoặc sai số lượng', () => {
  assert.throws(() => parseCatalog(groups.slice(1)));
  const invalid = structuredClone(groups);
  invalid[0].items[0].code = invalid[0].items[1].code;
  assert.throws(() => parseCatalog(invalid));
});
test('Nhật Lệ nhận NFC, khoảng trắng và bí danh chính xác', () => {
  for (const s of ['Nhật Lệ', ' TRẠM  NHẬT LỆ ', 'Nút giao Nhật Lệ', 'Nhật Lệ'.normalize('NFD')]) {
    const p = stationProfile(s, profiles);
    assert.deepEqual(p.inboundLanes, [1]);
    assert.deepEqual(p.outboundLanes, [2, 3]);
  }
});
test('trạm thường và tên gần giống không bị nhận nhầm Nhật Lệ', () => {
  for (const s of ['Trạm kiểm thử', 'Nhật Lệ khác', '']) {
    const p = stationProfile(s, profiles);
    assert.deepEqual(p.inboundLanes, [1, 2]);
    assert.deepEqual(p.outboundLanes, [3, 4]);
  }
});
test('danh mục chính theo khu vực; hạng mục liên quan tách riêng', () => {
  for (const area of ['gantry_in', 'gantry_out'])
    assert.equal(catalogForArea(catalog, area).length, 14);
  assert.equal(catalogForArea(catalog, 'cabin').length, 6);
  assert(catalogForArea(catalog, 'cabin', true).some((i) => i.code === 'I.6.1-2'));
  assert(catalogForArea(catalog, 'office', true).some((i) => i.code === 'II.12'));
});
test('tên nhập tay không cần chọn mã; chưa chọn làn khác không theo làn', () => {
  assert.equal(
    validateEquipment({ ...fixtureEquipment(), catalogCode: '', name: ' Anten RFID ' }).name,
    'Anten RFID',
  );
  assert.throws(() => validateEquipment({ ...fixtureEquipment(), laneMode: 'unset' }));
  assert.throws(() => validateEquipment({ ...fixtureEquipment(), name: ' ' }));
  assert.notEqual(laneLabel('unset', []), laneLabel('none', []));
});
test('làn linh hoạt, loại trùng và không dùng gợi ý danh mục để khoá', () => {
  assert.deepEqual(
    validateEquipment({ ...fixtureEquipment(), laneMode: 'specific', lanes: [4, 2, 2, 1] }).lanes,
    [1, 2, 4],
  );
  assert.throws(() => validateEquipment({ ...fixtureEquipment(), laneMode: 'none', lanes: [1] }));
  assert.throws(() =>
    validateEquipment({ ...fixtureEquipment(), laneMode: 'specific', lanes: [0] }),
  );
});
test('giai đoạn theo từng khu vực độc lập, mặc định trước', () => {
  const s = fixtureSession();
  assert.equal(phaseFor(s, 'gantry_in'), 'during');
  assert.equal(phaseFor(s, 'gantry_out'), 'before');
});
test('GPS thiếu và không hợp lệ không được tính thành ảnh đủ trường', () => {
  for (const gps of [
    null,
    { lat: NaN, lng: 0, accuracy: 2, timestamp: 1 },
    { lat: 91, lng: 1, accuracy: 2, timestamp: 1 },
    { lat: 0, lng: 1, accuracy: -1, timestamp: 1 },
  ])
    assert.equal(usableGps(gps), null);
  assert.equal(usableGps({ lat: 0, lng: 0, accuracy: 1, timestamp: 1000 }, 1000).lat, 0);
});
test('stamp giữ thời điểm chụp, ghi GPS cũ, bỏ dòng Không theo làn', () => {
  const photo = fixturePhoto();
  photo.gps = {
    lat: 17.1,
    lng: 106.1,
    accuracy: 8,
    timestamp: Date.parse(photo.capturedAt) - 60000,
  };
  const lines = stampLines(photo).join('\n');
  assert.match(lines, /GPS cập nhật/);
  assert.match(lines, /17\.100000/);
  assert.doesNotMatch(lines, /Không theo làn/);
  assert.match(stampLines({ ...photo, gps: null }).join('\n'), /BẢN NHÁP — GPS KHÔNG KHẢ DỤNG/);
});
test('đóng dấu xuống dòng cả nhãn dài không khoảng trắng, nằm trong ảnh dọc/ngang', () => {
  const ctx = {
    font: '',
    measureText(text) {
      return { width: [...text].length * parseFloat(this.font) * 0.6 };
    },
  };
  const p = { ...fixturePhoto(), station: 'TRẠM '.repeat(24), deviceName: 'Ă'.repeat(180) };
  for (const [w, h] of [
    [4080, 3060],
    [3060, 4080],
    [320, 240],
    [640, 360],
  ]) {
    const l = stampLayout(ctx, p, w, h);
    assert(l.top >= 0);
    assert(l.top + l.boxHeight <= h);
    assert(l.boxHeight <= h * 0.65 + 1);
    assert(l.lines.every((line) => ctx.measureText(line).width <= w - 4 * l.padding + 1));
  }
  assert(wrapLines(ctx, ['Ă'.repeat(180)], 100).length > 1);
});
test('bắt hình đồng bộ trước khi mã hoá JPEG hoàn tất; giữ nguyên độ phân giải', async () => {
  const old = globalThis.document;
  const events = [];
  globalThis.document = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            drawImage() {
              events.push('frame');
            },
          };
        },
        toBlob(callback) {
          events.push('encode');
          setTimeout(() => callback(new Blob(['TEST'], { type: 'image/jpeg' })), 1);
        },
      };
    },
  };
  try {
    const c = new Camera();
    c.video = { readyState: 2, videoWidth: 4080, videoHeight: 3060 };
    const frame = c.capture();
    events.push('returned');
    assert.deepEqual(events, ['frame', 'encode', 'returned']);
    assert.equal(frame.canvas.width, 4080);
    assert.equal(frame.canvas.height, 3060);
    await frame.original;
  } finally {
    globalThis.document = old;
  }
});
test('rời camera khi đang xin quyền: stream đến muộn được đóng, không mở lại camera ngầm', async () => {
  const oldSecure = globalThis.isSecureContext,
    oldDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  let resolveStream,
    stops = 0;
  globalThis.isSecureContext = true;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () =>
        new Promise((resolve) => {
          resolveStream = resolve;
        }),
    },
  });
  try {
    const c = new Camera(),
      opening = c.open({});
    c.stop();
    resolveStream({ getTracks: () => [{ stop: () => stops++ }], getVideoTracks: () => [] });
    await assert.rejects(() => opening, /Đã rời camera/);
    assert(stops >= 1);
    assert.equal(c.stream, null);
  } finally {
    globalThis.isSecureContext = oldSecure;
    if (oldDevices) Object.defineProperty(navigator, 'mediaDevices', oldDevices);
    else delete navigator.mediaDevices;
  }
});
test('lưu và mở lại: tên trạm, giai đoạn, ảnh gốc và ảnh đóng dấu nguyên vẹn', async () => {
  const s = await ready();
  await s.addPhoto(fixturePhoto());
  const reopened = await open();
  const d = await reopened.load();
  assert.equal(d.settings.lastStation, 'KIỂM THỬ — KHÔNG PHẢI HỒ SƠ');
  assert.equal(phaseFor(d.sessions[0], 'gantry_in'), 'during');
  const photo = await reopened.get('photos', 'photo-a');
  assert.equal(await photo.original.text(), 'TEST ORIGINAL');
  assert.equal(await photo.stamped.text(), 'TEST STAMPED');
  assert.equal(d.photos[0].status, 'incomplete');
  assert(!('original' in d.photos[0]));
});
test('chụp bổ sung không ghi đè; ID trùng bị từ chối nguyên tử', async () => {
  const s = await ready();
  await s.addPhoto(fixturePhoto());
  await s.addPhoto(fixturePhoto('photo-b'));
  await assert.rejects(() => s.addPhoto(fixturePhoto()));
  assert.equal((await s.load()).photos.length, 2);
  assert.equal(await (await s.get('photos', 'photo-a')).original.text(), 'TEST ORIGINAL');
});
test('chỉ GPS hợp lệ mới được ghi complete, giữ nguyên timestamp của fix', async () => {
  const s = await ready(),
    p = fixturePhoto();
  p.gps = { lat: 17, lng: 106, accuracy: 9, timestamp: Date.parse(p.capturedAt) - 45000 };
  await s.addPhoto(p);
  const stored = await s.get('photos', p.id);
  assert.equal(stored.status, 'complete');
  assert.equal(stored.gps.timestamp, p.gps.timestamp);
});
test('không lưu ảnh nếu sai quan hệ thiết bị/đợt/khu vực hoặc thiếu blob', async () => {
  const s = await ready();
  for (const p of [
    { ...fixturePhoto(), equipmentId: 'missing' },
    { ...fixturePhoto(), sessionId: 'wrong' },
    { ...fixturePhoto(), areaId: 'office' },
    { ...fixturePhoto(), stamped: new Blob([]) },
  ])
    await assert.rejects(() => s.addPhoto(p));
  assert.equal((await s.load()).photos.length, 0);
});
test('xoá ảnh được chọn xoá cả bản gốc/stamp/index, giữ ảnh còn lại', async () => {
  const s = await ready();
  await s.addPhoto(fixturePhoto());
  await s.addPhoto(fixturePhoto('photo-b'));
  await s.deletePhotos(['photo-a']);
  assert.equal(await s.get('photos', 'photo-a'), undefined);
  assert.deepEqual(
    (await s.load()).photos.map((p) => p.id),
    ['photo-b'],
  );
});
test('xoá thiết bị chỉ xoá ảnh thiết bị đó; không xoá thiết bị khác/đợt khác', async () => {
  const s = await ready();
  await s.addEquipment(fixtureEquipment('device-b'));
  await s.addPhoto(fixturePhoto());
  await s.addPhoto(fixturePhoto('photo-b', 'device-b'));
  await s.createSession(fixtureSession('round-b'));
  await s.addEquipment(fixtureEquipment('device-c', 'round-b'));
  await s.addPhoto(fixturePhoto('photo-c', 'device-c', 'round-b'));
  await s.deleteScope('round-a', ['device-a']);
  const d = await s.load();
  assert.equal(d.sessions.length, 2);
  assert.equal(d.equipment.length, 2);
  assert.equal(d.photos.length, 2);
  assert.equal(await s.get('photos', 'photo-a'), undefined);
});
test('xoá đợt nguyên tử; job camera đến muộn không làm sống lại dữ liệu', async () => {
  const s = await ready();
  await s.addPhoto(fixturePhoto());
  await s.createSession(fixtureSession('round-b'));
  await s.deleteScope('round-a');
  const d = await s.load();
  assert.equal(d.sessions.length, 1);
  assert.equal(d.equipment.length, 0);
  assert.equal(d.photos.length, 0);
  await assert.rejects(() => s.addPhoto(fixturePhoto('late')));
  await assert.rejects(() => s.updateSession(fixtureSession()));
  assert.equal((await s.load()).sessions.length, 1);
});
test('xuất ZIP có tên Unicode, CRC chuẩn, cả ảnh gốc và ảnh đóng dấu', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const zip = await makeZip([{ name: 'Ảnh thử.jpg', blob: new Blob(['TEST']) }]),
    bytes = new Uint8Array(await zip.arrayBuffer()),
    v = new DataView(bytes.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint16(6, true), 0x800);
  assert.equal(v.getUint32(bytes.length - 22, true), 0x06054b50);
  const bundle = await exportBundle([fixturePhoto()]),
    buffer = new Uint8Array(await bundle.arrayBuffer());
  assert.match(new TextDecoder().decode(buffer), /anh-goc\/photo-a.jpg/);
  assert.match(new TextDecoder().decode(buffer), /anh-dong-dau\/photo-a.jpg/);
  assert(!('stamped' in photoMetadata(fixturePhoto())));
});
