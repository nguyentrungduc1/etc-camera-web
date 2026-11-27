import { photoMetadata } from './domain.js?v=0.1.1';
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// Store-only ZIP: no external service, CDN, compression library or photo upload.
export async function makeZip(entries) {
  const chunks = [],
    central = [];
  let offset = 0;
  if (entries.length > 65535) throw Error('Quá nhiều tệp cho một lần xuất.');
  for (const entry of entries) {
    const name = encoder.encode(entry.name),
      bytes = new Uint8Array(await entry.blob.arrayBuffer()),
      crc = crc32(bytes);
    if (bytes.length > 0xffffffff || offset + bytes.length > 0xffffffff)
      throw Error('Bộ ảnh quá lớn. Hãy xuất từng phần nhỏ hơn.');
    const header = new Uint8Array(30 + name.length),
      h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x800, true);
    h.setUint16(12, 33, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, bytes.length, true);
    h.setUint32(22, bytes.length, true);
    h.setUint16(26, name.length, true);
    header.set(name, 30);
    const cd = new Uint8Array(46 + name.length),
      v = new DataView(cd.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, 0x800, true);
    v.setUint16(14, 33, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, bytes.length, true);
    v.setUint32(24, bytes.length, true);
    v.setUint16(28, name.length, true);
    v.setUint32(42, offset, true);
    cd.set(name, 46);
    chunks.push(header, entry.blob);
    central.push(cd);
    offset += header.length + bytes.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0),
    end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true);
  e.setUint16(10, entries.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}
export const photoFile = (p) =>
  new File([p.stamped], `ETC_${p.capturedAt.replace(/[:.]/g, '-')}_${p.id}.jpg`, {
    type: 'image/jpeg',
  });
export async function exportBundle(photos) {
  const entries = [
    {
      name: 'metadata.json',
      blob: new Blob(
        [JSON.stringify({ schemaVersion: 1, photos: photos.map(photoMetadata) }, null, 2)],
        { type: 'application/json' },
      ),
    },
  ];
  for (const p of photos) {
    entries.push({ name: `anh-dong-dau/${p.id}.jpg`, blob: p.stamped });
    entries.push({ name: `anh-goc/${p.id}.jpg`, blob: p.original });
  }
  return makeZip(entries);
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
