export const AREAS = {
  gantry_in: 'Giá long môn – Làn vào',
  gantry_out: 'Giá long môn – Làn ra',
  island: 'Đảo thu phí',
  cabin: 'Cabin thu phí',
  office: 'Nhà điều hành',
  other: 'Khu vực khác',
};
export const PHASES = { before: 'TRƯỚC', during: 'TRONG', after: 'SAU' };
const groupsByArea = {
  gantry_in: 'I.1',
  gantry_out: 'I.1',
  island: 'I.2',
  cabin: 'I.3',
  office: 'I.4',
  other: 'I.5',
};
const extraByArea = {
  gantry_in: ['I.5.1-5', 'I.5.7', 'I.6.1-2', 'II.1', 'II.3', 'II.4', 'II.5'],
  gantry_out: ['I.5.1-5', 'I.5.7', 'I.6.1-2', 'II.1', 'II.3', 'II.4', 'II.5'],
  island: ['I.5.1-5', 'II.6'],
  cabin: ['I.5.1-5', 'I.6.1-2', 'II.6'],
  office: ['I.5.1-5', 'I.5.8', 'II.7', 'II.8', 'II.9', 'II.10', 'II.11', 'II.12'],
  other: ['II.2', 'II.13', 'II.14', 'II.15'],
};
export function parseCatalog(groups) {
  const counts = { 'I.1': 14, 'I.2': 8, 'I.3': 6, 'I.4': 5, 'I.5': 3, 'I.6': 1, II: 15 };
  if (
    groups.length !== 7 ||
    new Set(groups.map((g) => g.code)).size !== 7 ||
    groups.some((g) => counts[g.code] !== g.items.length)
  )
    throw Error('Sai nhóm danh mục');
  const items = groups.flatMap((g) =>
    g.items.map((i) => ({ ...i, group: g.code, groupName: g.name })),
  );
  if (
    items.length !== 52 ||
    new Set(items.map((i) => i.code)).size !== 52 ||
    !items.some((i) => i.code === 'I.5.1-5') ||
    !items.some((i) => i.code === 'I.6.1-2')
  )
    throw Error('Sai 52 mã danh mục');
  return items;
}
export const normalizeName = (v) =>
  v.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
export function stationProfile(name, profiles) {
  return (
    profiles.find(
      (p) =>
        p.key !== 'default' &&
        [p.stationName, ...(p.aliases || [])].some((n) => normalizeName(n) === normalizeName(name)),
    ) || profiles.find((p) => p.key === 'default')
  );
}
export function catalogForArea(items, area, related = false) {
  return items.filter((i) =>
    related ? extraByArea[area]?.includes(i.code) : i.group === groupsByArea[area],
  );
}
export const phaseFor = (session, area) => session.phases[area] || 'before';
export function laneLabel(mode, lanes) {
  return mode === 'none'
    ? 'Không theo làn'
    : mode === 'specific'
      ? `Làn ${[...lanes].sort((a, b) => a - b).join(', ')}`
      : 'Chưa chọn làn';
}
export function validateEquipment(e) {
  if (!e.name.trim() || e.name.trim().length > 180)
    throw Error('Nhập hoặc chọn tên thiết bị (tối đa 180 ký tự).');
  if (!(e.areaId in AREAS)) throw Error('Khu vực không hợp lệ.');
  if (!['none', 'specific'].includes(e.laneMode)) throw Error('Chọn làn hoặc Không theo làn.');
  if (
    e.laneMode === 'specific' &&
    (!e.lanes.length || e.lanes.some((n) => !Number.isInteger(n) || n < 1 || n > 4))
  )
    throw Error('Làn không hợp lệ.');
  if (e.laneMode === 'none' && e.lanes.length)
    throw Error('Không theo làn phải có danh sách làn rỗng.');
  return { ...e, name: e.name.trim(), lanes: [...new Set(e.lanes)].sort((a, b) => a - b) };
}
export function displayTime(value) {
  const d = new Date(value),
    p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
export function usableGps(gps, capturedAt = Date.now()) {
  return gps &&
    Number.isFinite(gps.lat) &&
    Math.abs(gps.lat) <= 90 &&
    Number.isFinite(gps.lng) &&
    Math.abs(gps.lng) <= 180 &&
    Number.isFinite(gps.accuracy) &&
    gps.accuracy >= 0 &&
    Number.isFinite(gps.timestamp) &&
    gps.timestamp <= new Date(capturedAt).getTime() + 5000
    ? { ...gps }
    : null;
}
export function stampLines(photo) {
  const gps = usableGps(photo.gps, photo.capturedAt);
  return [
    `${photo.station} — ${PHASES[photo.phase]} BẢO DƯỠNG`,
    displayTime(photo.capturedAt),
    gps
      ? `GPS: ${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)} (±${gps.accuracy.toFixed(1)} m)`
      : 'BẢN NHÁP — GPS KHÔNG KHẢ DỤNG',
    ...(gps && new Date(photo.capturedAt).getTime() - gps.timestamp > 30000
      ? [`GPS cập nhật: ${displayTime(gps.timestamp)} (vị trí đã lấy trước)`]
      : []),
    `Khu vực: ${AREAS[photo.areaId]}`,
    `Thiết bị: ${photo.deviceName}${photo.catalogCode ? ` [${photo.catalogCode}]` : ''}`,
    ...(photo.laneMode === 'none' ? [] : [laneLabel(photo.laneMode, photo.lanes)]),
  ];
}
export function photoMetadata(p) {
  const { original, stamped, thumbnail, ...metadata } = p;
  return metadata;
}
