import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { forceCloseDatabase } from 'fake-indexeddb';
import { LocalStore } from '../dist/storage.js';
const stores = [],
  name = 'etc-storage-recovery-test';
const session = (id) => ({
  id,
  station: 'KIỂM THỬ KHÔNG PHẢI HỒ SƠ',
  startedAt: '2026-11-27T00:00:00Z',
  phases: { gantry_in: 'during' },
});
async function open(options = {}) {
  const s = new LocalStore(name, options);
  stores.push(s);
  await s.open();
  return s;
}
afterEach(async () => {
  for (const s of stores) s.invalidate();
  stores.length = 0;
  await new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = resolve;
    r.onerror = () => reject(r.error);
  });
});
test('kết nối bị close trước tạo đợt tự mở lại, giữ dữ liệu cũ và schema 1', async () => {
  const s = await open();
  await s.createSession(session('old'));
  s.db.close();
  await s.createSession(session('new'));
  assert.equal(s.db.version, 1);
  assert.deepEqual((await s.load()).sessions.map((x) => x.id).sort(), ['new', 'old']);
});
test('WebKit đóng kết nối bất ngờ: onclose loại handle cũ và khôi phục lượt đọc', async () => {
  const s = await open();
  await s.createSession(session('old'));
  const old = s.db;
  forceCloseDatabase(old);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(s.db, null);
  assert.equal((await s.load()).sessions[0].id, 'old');
  assert.notEqual(s.db, old);
});
test('nhiều lượt mở/khôi phục đồng thời chỉ tạo một kết nối mới', async () => {
  let opens = 0;
  const s = new LocalStore(name, {
    factory: {
      open(...args) {
        opens++;
        return indexedDB.open(...args);
      },
    },
  });
  stores.push(s);
  await Promise.all(Array.from({ length: 12 }, () => s.open()));
  assert.equal(opens, 1);
  await s.createSession(session('old'));
  s.db.close();
  const result = await Promise.all(Array.from({ length: 12 }, () => s.get('sessions', 'old')));
  assert(result.every((r) => r.id === 'old'));
  assert.equal(opens, 2);
});
test('onclose/versionchange đến muộn không đóng kết nối thay thế', async () => {
  const s = await open();
  const old = s.db,
    onclose = old.onclose,
    onversionchange = old.onversionchange;
  s.invalidate(old);
  await s.open();
  const replacement = s.db;
  onclose();
  onversionchange();
  assert.equal(s.db, replacement);
  await s.createSession(session('ok'));
});
test('lỗi đồng bộ giống ảnh iPhone được thử lại an toàn đúng một lần', async () => {
  const s = await open(),
    old = s.db,
    original = old.transaction.bind(old);
  let calls = 0;
  old.transaction = (...args) => {
    calls++;
    if (calls === 1)
      throw new DOMException(
        "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.",
        'InvalidStateError',
      );
    return original(...args);
  };
  await s.createSession(session('once'));
  assert.equal((await s.load()).sessions.length, 1);
  assert.notEqual(s.db, old);
});
test('transaction bị hủy khi mất kết nối: rollback rồi ghi lại, không sinh hai bản ghi', async () => {
  const s = await open();
  let attempts = 0;
  await s.transaction(['settings'], 'readwrite', (tx) => {
    attempts++;
    tx.objectStore('settings').add({ key: 'one', value: 42 });
    if (attempts === 1) {
      s.db.close();
      s.db.dispatchEvent(new Event('close'));
      tx.abort();
    }
  });
  assert.equal(attempts, 2);
  assert.deepEqual(await s.getAll('settings'), [{ key: 'one', value: 42 }]);
});
test('mở gặp UnknownError do mất server được tự thử lại', async () => {
  let attempts = 0;
  const s = await open({
    factory: {
      open(...args) {
        attempts++;
        if (attempts === 1) {
          const r = {};
          queueMicrotask(() => {
            r.error = new DOMException(
              'Connection to Indexed Database server lost.',
              'UnknownError',
            );
            r.onerror();
          });
          return r;
        }
        return indexedDB.open(...args);
      },
    },
  });
  await s.createSession(session('ok'));
  assert.equal(attempts, 2);
  assert.equal((await s.load()).sessions.length, 1);
});
test('lỗi đóng kết nối liên tục có giới hạn, không treo hoặc thử vô hạn', async () => {
  let attempts = 0;
  const s = await open({
    factory: {
      open(...args) {
        attempts++;
        const r = indexedDB.open(...args);
        r.addEventListener('success', () => r.result.close());
        return r;
      },
    },
  });
  await assert.rejects(
    () => s.createSession(session('no-write')),
    (e) => e.name === 'InvalidStateError',
  );
  assert.equal(attempts, 3);
});
test('trùng ID và thao tác bị từ chối không bị retry thành ghi đè', async () => {
  const s = await open();
  await s.createSession(session('same'));
  const db = s.db;
  await assert.rejects(
    () => s.createSession({ ...session('same'), station: 'ĐÃ SỬA SAI' }),
    (e) => e.name === 'ConstraintError',
  );
  assert.equal(s.db, db);
  assert.equal((await s.get('sessions', 'same')).station, 'KIỂM THỬ KHÔNG PHẢI HỒ SƠ');
  let calls = 0;
  await assert.rejects(() =>
    s.transaction(['settings'], 'readwrite', (tx) => {
      calls++;
      tx.abort();
    }),
  );
  assert.equal(calls, 1);
});
test('open bị treo hết hạn và đóng handle đến muộn, không chiếm kết nối mới', async () => {
  let request = {};
  const s = new LocalStore(name, {
    factory: {
      open() {
        return request;
      },
    },
    openTimeout: 15,
  });
  stores.push(s);
  await assert.rejects(
    () => s.open(),
    (e) => e.name === 'StorageTimeoutError',
  );
  let closed = 0;
  request.result = {
    close() {
      closed++;
    },
  };
  request.onsuccess();
  assert.equal(closed, 1);
  assert.equal(s.db, null);
  delete s.options.factory;
  await s.open();
  await s.createSession(session('recovered'));
});
test('transaction treo bị hủy, không tự lặp một lượt ghi chưa rõ kết quả', async () => {
  const s = await open({ transactionTimeout: 15 });
  let attempts = 0;
  s.db.transaction = () => {
    attempts++;
    const tx = {
      abort() {
        queueMicrotask(() => tx.onabort());
      },
    };
    return tx;
  };
  await assert.rejects(
    () => s.transaction(['settings'], 'readwrite', () => {}),
    (e) => e.name === 'StorageTimeoutError',
  );
  assert.equal(attempts, 1);
});
test('ảnh Blob phiên bản cũ tiếp tục đọc đúng bytes, không cần migration hoặc xoá DB', async () => {
  const s = await open(),
    legacy = {
      id: 'legacy',
      original: new Blob(['ORIGINAL'], { type: 'image/jpeg' }),
      stamped: new Blob(['STAMPED'], { type: 'image/jpeg' }),
    };
  await s.transaction(['photos'], 'readwrite', (tx) => {
    tx.objectStore('photos').add(legacy);
  });
  s.db.close();
  const p = await s.get('photos', 'legacy');
  assert.equal(await p.original.text(), 'ORIGINAL');
  assert.equal(await p.stamped.text(), 'STAMPED');
});
test('ảnh mới lưu bằng bytes để tránh lỗi Blob WebKit, đọc lại giữ đúng định dạng', async () => {
  const s = await open();
  await s.createSession(session('session'));
  await s.addEquipment({
    id: 'equipment',
    sessionId: 'session',
    areaId: 'gantry_in',
    name: 'THIẾT BỊ KIỂM THỬ',
    catalogCode: '',
    laneMode: 'none',
    lanes: [],
  });
  const photo = {
    id: 'new-photo',
    sessionId: 'session',
    equipmentId: 'equipment',
    areaId: 'gantry_in',
    phase: 'before',
    capturedAt: '2026-11-27T00:00:00Z',
    original: new Blob(['ORIGINAL'], { type: 'image/jpeg' }),
    stamped: new Blob(['STAMPED'], { type: 'image/jpeg' }),
    thumbnail: new Blob(['THUMB'], { type: 'image/png' }),
  };
  await s.addPhoto(photo);
  let r;
  await s.transaction(['photos'], 'readonly', (tx) => {
    r = tx.objectStore('photos').get(photo.id);
  });
  assert(r.result.original instanceof ArrayBuffer);
  assert(r.result.stamped instanceof ArrayBuffer);
  const decoded = await s.get('photos', photo.id);
  assert(decoded.original instanceof Blob);
  assert.equal(await decoded.original.text(), 'ORIGINAL');
  assert.equal(decoded.thumbnail.type, 'image/png');
  assert(!('_binaryVersion' in decoded));
  assert(!('_binaryVersion' in (await s.get('photoIndex', photo.id))));
});
