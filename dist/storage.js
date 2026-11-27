import { photoMetadata, validateEquipment, usableGps, AREAS, PHASES } from './domain.js';
export class LocalStore {
  constructor(name='etc-camera-web-v1'){this.name=name;}
  async open() {
    if (!globalThis.indexedDB) throw Error('Trình duyệt không hỗ trợ lưu ảnh cục bộ. Hãy mở bằng Safari hoặc Chrome.');
    this.db = await new Promise((resolve,reject)=>{
      const request = indexedDB.open(this.name,1);
      request.onupgradeneeded = ()=>{
        const db=request.result;
        db.createObjectStore('sessions',{keyPath:'id'});
        const devices=db.createObjectStore('equipment',{keyPath:'id'});
        devices.createIndex('sessionId','sessionId');
        const photos=db.createObjectStore('photos',{keyPath:'id'});
        photos.createIndex('sessionId','sessionId'); photos.createIndex('equipmentId','equipmentId');
        db.createObjectStore('photoIndex',{keyPath:'id'});
        db.createObjectStore('settings',{keyPath:'key'});
      };
      request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error('Đóng các tab ETC khác rồi mở lại.'));
    });
    this.db.onversionchange=()=>this.db.close();
  }
  transaction(names,mode,action) {
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(names,mode); let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error||Error('Không lưu được. Dữ liệu trước đó được giữ nguyên.'));
      tx.onerror=()=>{};
      try { result=action(tx); } catch(e) { tx.abort(); reject(e); }
    });
  }
  async getAll(name) {
    let request; await this.transaction([name],'readonly',tx=>{request=tx.objectStore(name).getAll();}); return request.result;
  }
  async get(name,id) {
    let request; await this.transaction([name],'readonly',tx=>{request=tx.objectStore(name).get(id);}); return request.result;
  }
  async load() {
    const [sessions,equipment,photos,settings]=await Promise.all(['sessions','equipment','photoIndex','settings'].map(n=>this.getAll(n)));
    return {sessions,equipment,photos,settings:Object.fromEntries(settings.map(s=>[s.key,s.value]))};
  }
  async createSession(session) {
    await this.transaction(['sessions','settings'],'readwrite',tx=>{
      tx.objectStore('sessions').add(session);
      tx.objectStore('settings').put({key:'lastStation',value:session.station});
    });
  }
  async updateSession(session) {
    // Update only an existing round; a late camera job must never resurrect a deleted one.
    await this.transaction(['sessions'],'readwrite',tx=>{
      const s=tx.objectStore('sessions'),r=s.get(session.id);
      r.onsuccess=()=>{ if(r.result) s.put(session); else tx.abort(); };
    });
  }
  async addEquipment(e) {
    const valid=validateEquipment(e);
    await this.transaction(['sessions','equipment'],'readwrite',tx=>{
      const r=tx.objectStore('sessions').get(e.sessionId);
      r.onsuccess=()=>{ if(r.result) tx.objectStore('equipment').add(valid); else tx.abort(); };
    });
  }
  async addPhoto(photo) {
    if (!(photo.original instanceof Blob) || !(photo.stamped instanceof Blob) || !photo.original.size || !photo.stamped.size || !(photo.areaId in AREAS) || !(photo.phase in PHASES)) throw Error('Ảnh không hợp lệ.');
    const saved={...photo,gps:usableGps(photo.gps,photo.capturedAt)};
    saved.status=saved.gps ? 'complete':'incomplete';
    await this.transaction(['sessions','equipment','photos','photoIndex'],'readwrite',tx=>{
      const r=tx.objectStore('equipment').get(photo.equipmentId);
      r.onsuccess=()=>{
        const e=r.result;
        if (!e || e.sessionId!==photo.sessionId || e.areaId!==photo.areaId) {tx.abort();return;}
        tx.objectStore('photos').add(saved);
        tx.objectStore('photoIndex').add(photoMetadata(saved));
      };
    });
    return photoMetadata(saved);
  }
  async deletePhotos(ids) {
    await this.transaction(['photos','photoIndex'],'readwrite',tx=>{
      for(const id of ids) {tx.objectStore('photos').delete(id);tx.objectStore('photoIndex').delete(id);}
    });
  }
  async deleteScope(sessionId,equipmentIds=null) {
    await this.transaction(['sessions','equipment','photos','photoIndex'],'readwrite',tx=>{
      if (!equipmentIds) tx.objectStore('sessions').delete(sessionId);
      const equipment=tx.objectStore('equipment'), photos=tx.objectStore('photos');
      const r=equipment.index('sessionId').openCursor(IDBKeyRange.only(sessionId));
      r.onsuccess=()=>{const c=r.result;if(c){if(!equipmentIds||equipmentIds.includes(c.value.id))c.delete();c.continue();}};
      const p=photos.index('sessionId').openCursor(IDBKeyRange.only(sessionId));
      p.onsuccess=()=>{const c=p.result;if(c){if(!equipmentIds||equipmentIds.includes(c.value.equipmentId)){tx.objectStore('photoIndex').delete(c.value.id);c.delete();}c.continue();}};
    });
  }
}
