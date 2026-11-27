import { photoMetadata, validateEquipment, usableGps, AREAS, PHASES } from './domain.js?v=0.1.1';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const isConnectionError = (error) =>
  error?.name === 'InvalidStateError' ||
  (['UnknownError', 'AbortError'].includes(error?.name) &&
    /connection|database.*(?:clos|lost)|server.*lost/i.test(error.message || ''));
export function storageMessage(error) {
  if (error?.name === 'QuotaExceededError')
    return 'Bộ nhớ trình duyệt đã đầy. Hãy xuất ảnh cũ để giữ an toàn, rồi thử lại.';
  if (isConnectionError(error) || error?.name === 'StorageTimeoutError')
    return 'Chưa kết nối lại được bộ nhớ. Hãy thử lại; không cần xoá dữ liệu trình duyệt.';
  if (error?.name === 'SecurityError')
    return 'Trình duyệt chưa cho phép lưu dữ liệu. Hãy mở link bằng Safari và thử lại.';
  if (['UnknownError', 'AbortError'].includes(error?.name))
    return 'Trình duyệt tạm ngắt lưu trữ. Hãy thử lại, không xoá dữ liệu hoặc đóng tab khi đang giữ ảnh.';
  return error?.message || 'Thao tác chưa thành công. Dữ liệu đã lưu được giữ nguyên.';
}
async function encodePhoto(photo) {
  const record = { ...photo, _binaryVersion: 1, _binaryTypes: {} };
  // WebKit can fail while preparing Blob backing files. Persist the exact JPEG bytes
  // instead, outside the transaction; keep reading old Blob records without migration.
  await Promise.all(
    ['original', 'stamped', 'thumbnail'].map(async (key) => {
      if (photo[key] instanceof Blob) {
        record._binaryTypes[key] = photo[key].type;
        record[key] = await photo[key].arrayBuffer();
      }
    }),
  );
  return record;
}
function decodePhoto(record) {
  if (!record || record._binaryVersion !== 1) return record;
  const { _binaryVersion, _binaryTypes, ...photo } = record;
  for (const key of ['original', 'stamped', 'thumbnail'])
    if (photo[key] instanceof ArrayBuffer)
      photo[key] = new Blob([photo[key]], { type: _binaryTypes[key] || 'image/jpeg' });
  return photo;
}
export class LocalStore {
  constructor(name = 'etc-camera-web-v1', options = {}) {
    this.name = name;
    this.options = options;
    this.db = null;
    this.opening = null;
  }
  invalidate(db = this.db) {
    if (this.db === db) this.db = null;
    try {
      db?.close();
    } catch {
      /* A disconnected WebKit connection may already be closed. */
    }
  }
  async open() {
    if (this.db) return this.db;
    if (this.opening) return this.opening;
    const opening = this.connect();
    this.opening = opening;
    try {
      return await opening;
    } finally {
      if (this.opening === opening) this.opening = null;
    }
  }
  async connect() {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.openOnce();
      } catch (error) {
        if (!isConnectionError(error) || attempt >= 2) throw error;
        await pause(40 * (attempt + 1));
      }
    }
  }
  openOnce() {
    // Re-read the factory after a WebKit storage-process disconnect.
    const factory = this.options.factory || globalThis.indexedDB;
    if (!factory)
      throw Error('Trình duyệt không hỗ trợ lưu ảnh cục bộ. Hãy mở bằng Safari hoặc Chrome.');
    return new Promise((resolve, reject) => {
      let settled = false,
        request;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const error = Error(
          'Mở bộ nhớ quá lâu. Hãy thử lại hoặc đóng tab ETC khác, không xoá dữ liệu.',
        );
        error.name = 'StorageTimeoutError';
        reject(error);
      }, this.options.openTimeout ?? 8000);
      const fail = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };
      try {
        request = factory.open(this.name, 1);
      } catch (error) {
        fail(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (settled) {
          request.transaction.abort();
          return;
        }
        // Keep the existing name/version and records. No reset/delete/recreation of user data.
        if (!db.objectStoreNames.contains('sessions'))
          db.createObjectStore('sessions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('equipment')) {
          const devices = db.createObjectStore('equipment', { keyPath: 'id' });
          devices.createIndex('sessionId', 'sessionId');
        }
        if (!db.objectStoreNames.contains('photos')) {
          const photos = db.createObjectStore('photos', { keyPath: 'id' });
          photos.createIndex('sessionId', 'sessionId');
          photos.createIndex('equipmentId', 'equipmentId');
        }
        if (!db.objectStoreNames.contains('photoIndex'))
          db.createObjectStore('photoIndex', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings'))
          db.createObjectStore('settings', { keyPath: 'key' });
      };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.db = db;
        // Capture this connection: a delayed event must not close a newer replacement.
        db.onclose = () => {
          if (this.db === db) this.db = null;
        };
        db.onversionchange = () => this.invalidate(db);
        resolve(db);
      };
      request.onerror = () => fail(request.error);
      request.onblocked = () => {
        /* Keep waiting briefly for another tab to release its connection. */
      };
    });
  }
  async transaction(names, mode, action) {
    for (let attempt = 0; ; attempt++) {
      const db = await this.open();
      try {
        return await this.runTransaction(db, names, mode, action);
      } catch (error) {
        // Only replay a lost connection or an explicitly aborted operation. Never replay
        // a committed write, quota failure, duplicate ID or a business-rule rejection.
        if (error.transactionAborted && error.name === 'AbortError') await pause(20);
        const disconnected =
          isConnectionError(error) ||
          (error.transactionAborted && error.name === 'AbortError' && this.db !== db);
        if (!disconnected || attempt >= 2) throw error;
        this.invalidate(db);
        await pause(40 * (attempt + 1));
      }
    }
  }
  runTransaction(db, names, mode, action) {
    return new Promise((resolve, reject) => {
      let tx, result, requestError, timeoutError, actionError;
      try {
        tx = db.transaction(names, mode);
      } catch (error) {
        reject(error);
        return;
      }
      const timer = setTimeout(() => {
        timeoutError = Error(
          'Lưu bộ nhớ quá lâu. Ảnh đang chụp vẫn được giữ trong tab để thử lại.',
        );
        timeoutError.name = 'StorageTimeoutError';
        try {
          tx.abort();
        } catch {
          // Commit outcome is ambiguous until oncomplete/onabort. Do not replay a write.
          clearTimeout(timer);
          reject(timeoutError);
        }
      }, this.options.transactionTimeout ?? 15000);
      tx.oncomplete = () => {
        clearTimeout(timer);
        resolve(result);
      };
      tx.onabort = () => {
        clearTimeout(timer);
        const error =
          timeoutError ||
          actionError ||
          tx.error ||
          requestError ||
          Error('Không lưu được. Dữ liệu trước đó được giữ nguyên.');
        error.transactionAborted = true;
        reject(error);
      };
      tx.onerror = (event) => {
        requestError = event.target.error;
      };
      try {
        result = action(tx);
        if (result && typeof result.then === 'function')
          throw Error('Thao tác trong transaction phải đồng bộ.');
      } catch (error) {
        actionError = error;
        try {
          tx.abort();
        } catch {
          clearTimeout(timer);
          reject(error);
        }
      }
    });
  }
  async getAll(name) {
    let request;
    await this.transaction([name], 'readonly', (tx) => {
      request = tx.objectStore(name).getAll();
    });
    return name === 'photos' ? request.result.map(decodePhoto) : request.result;
  }
  async get(name, id) {
    let request;
    await this.transaction([name], 'readonly', (tx) => {
      request = tx.objectStore(name).get(id);
    });
    return name === 'photos' ? decodePhoto(request.result) : request.result;
  }
  async load() {
    const names = ['sessions', 'equipment', 'photoIndex', 'settings'];
    let requests;
    await this.transaction(names, 'readonly', (tx) => {
      requests = names.map((name) => tx.objectStore(name).getAll());
    });
    const [sessions, equipment, photos, settings] = requests.map((r) => r.result);
    return {
      sessions,
      equipment,
      photos,
      settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    };
  }
  async createSession(session) {
    await this.transaction(['sessions', 'settings'], 'readwrite', (tx) => {
      tx.objectStore('sessions').add(session);
      tx.objectStore('settings').put({ key: 'lastStation', value: session.station });
    });
  }
  async updateSession(session) {
    // Update only an existing round; a late camera job must never resurrect a deleted one.
    await this.transaction(['sessions'], 'readwrite', (tx) => {
      const s = tx.objectStore('sessions'),
        r = s.get(session.id);
      r.onsuccess = () => {
        if (r.result) s.put(session);
        else tx.abort();
      };
    });
  }
  async addEquipment(e) {
    const valid = validateEquipment(e);
    await this.transaction(['sessions', 'equipment'], 'readwrite', (tx) => {
      const r = tx.objectStore('sessions').get(e.sessionId);
      r.onsuccess = () => {
        if (r.result) tx.objectStore('equipment').add(valid);
        else tx.abort();
      };
    });
  }
  async addPhoto(photo) {
    if (
      !(photo.original instanceof Blob) ||
      !(photo.stamped instanceof Blob) ||
      !photo.original.size ||
      !photo.stamped.size ||
      !(photo.areaId in AREAS) ||
      !(photo.phase in PHASES)
    )
      throw Error('Ảnh không hợp lệ.');
    const saved = { ...photo, gps: usableGps(photo.gps, photo.capturedAt) };
    saved.status = saved.gps ? 'complete' : 'incomplete';
    const encoded = await encodePhoto(saved);
    await this.transaction(['sessions', 'equipment', 'photos', 'photoIndex'], 'readwrite', (tx) => {
      const r = tx.objectStore('equipment').get(photo.equipmentId);
      r.onsuccess = () => {
        const e = r.result;
        if (!e || e.sessionId !== photo.sessionId || e.areaId !== photo.areaId) {
          tx.abort();
          return;
        }
        tx.objectStore('photos').add(encoded);
        tx.objectStore('photoIndex').add(photoMetadata(saved));
      };
    });
    return photoMetadata(saved);
  }
  async deletePhotos(ids) {
    await this.transaction(['photos', 'photoIndex'], 'readwrite', (tx) => {
      for (const id of ids) {
        tx.objectStore('photos').delete(id);
        tx.objectStore('photoIndex').delete(id);
      }
    });
  }
  async deleteScope(sessionId, equipmentIds = null) {
    await this.transaction(['sessions', 'equipment', 'photos', 'photoIndex'], 'readwrite', (tx) => {
      if (!equipmentIds) tx.objectStore('sessions').delete(sessionId);
      const equipment = tx.objectStore('equipment'),
        photos = tx.objectStore('photos');
      const r = equipment.index('sessionId').openCursor(IDBKeyRange.only(sessionId));
      r.onsuccess = () => {
        const c = r.result;
        if (c) {
          if (!equipmentIds || equipmentIds.includes(c.value.id)) c.delete();
          c.continue();
        }
      };
      const p = photos.index('sessionId').openCursor(IDBKeyRange.only(sessionId));
      p.onsuccess = () => {
        const c = p.result;
        if (c) {
          if (!equipmentIds || equipmentIds.includes(c.value.equipmentId)) {
            tx.objectStore('photoIndex').delete(c.value.id);
            c.delete();
          }
          c.continue();
        }
      };
    });
  }
}
