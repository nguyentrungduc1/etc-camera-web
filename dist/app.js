import {
  AREAS,
  PHASES,
  parseCatalog,
  stationProfile,
  catalogForArea,
  phaseFor,
  laneLabel,
  displayTime,
  usableGps,
  validateEquipment,
} from './domain.js?v=0.1.1';
import { LocalStore, storageMessage } from './storage.js?v=0.1.1';
import { Camera, LocationCache } from './camera.js?v=0.1.1';
import { drawStamp, thumbnail } from './watermark.js?v=0.1.1';
import { photoFile, exportBundle, download } from './export.js?v=0.1.1';

const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const app = $('#app'),
  store = new LocalStore(),
  camera = new Camera();
let data = { sessions: [], equipment: [], photos: [], settings: {} },
  catalog = [],
  profiles = [],
  sessionId = null,
  areaId = null,
  deviceId = null;
let view = 'home',
  busy = false,
  pending = null,
  streamGeneration = 0,
  urls = [],
  selectedPhotos = new Set(),
  galleryLimit = 60,
  offlineReady = false;
let filter = { area: '', phase: '', device: '' };
const gps = new LocationCache(updateGps);
const id = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : [...crypto.getRandomValues(new Uint32Array(4))]
        .map((v) => v.toString(16).padStart(8, '0'))
        .join('-');
const session = () => data.sessions.find((s) => s.id === sessionId);
const equipment = () =>
  data.equipment.filter((e) => e.sessionId === sessionId && e.areaId === areaId);
const phase = () => phaseFor(session(), areaId);
const photos = (device = null, area = null, p = null) =>
  data.photos.filter(
    (x) =>
      x.sessionId === sessionId &&
      (!device || x.equipmentId === device) &&
      (!area || x.areaId === area) &&
      (!p || x.phase === p),
  );
const countLabel = (list) =>
  Object.keys(PHASES)
    .map(
      (p) =>
        `${PHASES[p]}: ${list.filter((x) => x.phase === p && x.status === 'complete').length}/${list.filter((x) => x.phase === p).length}`,
    )
    .join(' · ');
const button = (label, action, cls = '', extra = '') =>
  `<button class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('#toast').hidden = true), 5000);
}
function message(error) {
  console.error(error);
  toast(storageMessage(error));
}
function listen(action, fn, root = app) {
  root.querySelectorAll(`[data-action="${action}"]`).forEach((el) =>
    el.addEventListener('click', (event) =>
      Promise.resolve()
        .then(() => fn(el, event))
        .catch(message),
    ),
  );
}
function freeUrls() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
}
function url(blob) {
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
}
function dialogOpen(dialog) {
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute('open', '');
}
function closeDialog(dialog) {
  if (dialog.close) dialog.close();
  else dialog.removeAttribute('open');
}
async function refresh() {
  data = await store.load();
}
async function navigate(next, { push = true } = {}) {
  if (busy || pending) {
    toast('Đang lưu ảnh. Vui lòng chờ hoặc thử lưu lại trước khi rời camera.');
    return;
  }
  streamGeneration++;
  camera.stop();
  freeUrls();
  view = next;
  if (push) history.pushState({ etc: true }, '');
  render();
}
function render() {
  $('#back').hidden = view === 'home';
  $('#title').textContent =
    view === 'home' ? 'Ảnh bảo dưỡng ETC' : session()?.station || 'Ảnh bảo dưỡng ETC';
  if (view === 'home') renderHome();
  else if (view === 'areas') renderAreas();
  else if (view === 'work') renderWork();
  else if (view === 'camera') renderCamera().catch(message);
  else if (view === 'gallery') renderGallery();
}
function updateGps() {
  const node = $('#gps-status');
  if (!node) return;
  const g = usableGps(gps.gps);
  node.textContent = g
    ? `GPS: ±${g.accuracy.toFixed(0)} m · cập nhật ${new Date(g.timestamp).toLocaleTimeString('vi-VN')}`
    : gps.message || 'Chưa có GPS — ảnh sẽ lưu bản nháp';
}
const gpsHtml = () =>
  `<div class="gps"><span id="gps-status"></span>${button('Lấy lại GPS', 'gps-retry', 'text-button')}</div>`;
function bindGps() {
  updateGps();
  listen('gps-retry', () => gps.retry());
}
function renderHome() {
  app.innerHTML = `<h1>Bắt đầu tại trạm</h1><p class="muted">Chụp theo khu vực · Trước / Trong / Sau</p>
    <form id="station-form"><label for="station-name">Tên trạm / nút giao</label><input id="station-name" maxlength="120" autocomplete="off" required value="${esc(data.settings.lastStation || '')}" placeholder="Nhập tên trạm">
    <p id="lane-hint" class="muted"></p><button class="primary wide" type="submit">＋ Tạo đợt làm việc</button></form>
    ${gpsHtml()}<h2>Tiếp tục đợt đã lưu</h2><div id="rounds"></div>
    <p class="hint">Ảnh chỉ lưu trong trình duyệt này. Hãy xuất bộ ảnh trước khi xoá dữ liệu Safari hoặc đổi điện thoại.</p>
    <p id="offline-state" class="offline-state">${offlineReady ? 'Sẵn sàng ngoại tuyến' : 'Đang chuẩn bị mở ngoại tuyến…'}</p>`;
  const input = $('#station-name'),
    hint = $('#lane-hint');
  const showHint = () => {
    const p = stationProfile(input.value, profiles);
    hint.textContent = `Hướng vào: ${p.inboundLanes.join(', ')} · Hướng ra: ${p.outboundLanes.join(', ')}`;
  };
  showHint();
  input.addEventListener('input', showHint);
  let creating = false,
    proposedSession = null;
  $('#station-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const station = input.value.trim();
    if (!station || creating) return;
    creating = true;
    const submit = event.submitter || $('#station-form button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Đang lưu đợt…';
    if (proposedSession?.station !== station)
      proposedSession = {
        id: id(),
        station,
        startedAt: new Date().toISOString(),
        lastArea: null,
        phases: {},
      };
    try {
      const s = proposedSession;
      // Reconcile an earlier uncertain commit with the same ID; never create a second round.
      const previous = await store.get('sessions', s.id);
      if (!previous) await store.createSession(s);
      if (!data.sessions.some((x) => x.id === s.id)) data.sessions.push(previous || s);
      data.settings.lastStation = station;
      sessionId = s.id;
      await navigate('areas');
      navigator.storage?.persist?.().catch(() => {});
    } catch (e) {
      message(e);
    } finally {
      creating = false;
      submit.disabled = false;
      submit.textContent = '＋ Tạo đợt làm việc';
    }
  });
  $('#rounds').innerHTML = data.sessions.length
    ? [...data.sessions]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .map(
          (s) =>
            `<article class="card row"><button class="open-card grow" data-action="resume" data-id="${esc(s.id)}"><h3>${esc(s.station)}</h3><span class="muted">${displayTime(s.startedAt)} · ${data.photos.filter((p) => p.sessionId === s.id).length} ảnh</span></button>${button('Xoá', 'delete-round', 'text-button danger', `data-id="${esc(s.id)}" aria-label="Xoá đợt ${esc(s.station)}"`)}</article>`,
        )
        .join('')
    : '<p class="empty">Chưa có đợt làm việc nào.</p>';
  listen('resume', async (el) => {
    sessionId = el.dataset.id;
    await navigate('areas');
  });
  listen('delete-round', async (el) => {
    const s = data.sessions.find((x) => x.id === el.dataset.id);
    if (
      confirm(
        `Xoá đợt “${s.station}” và toàn bộ thiết bị, ảnh gốc, ảnh đóng dấu trong trình duyệt?\nẢnh đã tải hoặc lưu vào thư viện cần xoá riêng.`,
      )
    ) {
      await store.deleteScope(s.id);
      await refresh();
      renderHome();
    }
  });
  bindGps();
}
function renderAreas() {
  const s = session(),
    p = stationProfile(s.station, profiles);
  app.innerHTML = `<h1>Chọn khu vực</h1><p class="muted">Hướng vào: ${p.inboundLanes.join(', ')} · Hướng ra: ${p.outboundLanes.join(', ')}</p>${button('Xem ảnh đợt này', 'gallery', 'wide')}
    ${Object.entries(AREAS)
      .map(
        ([key, label]) =>
          `<article class="card"><button class="open-card" data-action="area" data-id="${key}"><h3>${label}</h3><span class="muted">${countLabel(photos(null, key))}</span>${s.lastArea === key ? '<span class="eyebrow">Khu vực vừa làm</span>' : ''}</button></article>`,
      )
      .join('')}
    <p class="muted">Số ảnh: đủ trường / tổng số. Chưa có GPS được lưu bản nháp.</p>`;
  listen('area', async (el) => {
    const next = { ...s, lastArea: el.dataset.id };
    await store.updateSession(next);
    Object.assign(s, next);
    areaId = next.lastArea;
    deviceId = null;
    await navigate('work');
  });
  listen('gallery', () => openGallery());
}
function renderWork() {
  const list = equipment();
  if (!list.some((e) => e.id === deviceId)) deviceId = list[0]?.id || null;
  app.innerHTML = `<div class="row between"><h1>${AREAS[areaId]}</h1>${button('Ảnh', 'gallery')}</div>
    <div class="phases" aria-label="Giai đoạn">${Object.entries(PHASES)
      .map(([key, label]) =>
        button(label, 'phase', '', `data-phase="${key}" aria-pressed="${phase() === key}"`),
      )
      .join('')}</div>
    <p class="muted">Lượt ${PHASES[phase()]} cho cả khu vực. Chọn thiết bị rồi chụp.</p>${button('＋ Thêm thiết bị', 'add-device', 'wide')}
    <div id="devices">${list.length ? list.map((e) => `<article class="card device ${deviceId === e.id ? 'selected' : ''}"><input type="radio" name="device" id="d-${e.id}" value="${e.id}" ${deviceId === e.id ? 'checked' : ''}><label for="d-${e.id}">${esc(e.name)}<span class="eyebrow">${esc(e.catalogCode ? e.catalogCode + ' · ' : '')}${laneLabel(e.laneMode, e.lanes)}</span><span class="counts">${countLabel(photos(e.id))}</span></label>${button('Ảnh', 'device-photos', 'text-button', `data-id="${e.id}"`)}${button('Xoá', 'delete-device', 'text-button danger', `data-id="${e.id}"`)}</article>`).join('') : '<p class="empty">Thêm thiết bị thực tế trong khu vực này để bắt đầu.</p>'}</div>
    ${gpsHtml()}${button(`Chụp ${PHASES[phase()]}`, 'camera', 'primary wide', deviceId ? '' : 'disabled')}
    <p class="muted">Giữ nguyên khu vực và giai đoạn khi chụp thiết bị tiếp theo.</p>`;
  app.querySelectorAll('input[name=device]').forEach((node) =>
    node.addEventListener('change', () => {
      deviceId = node.value;
      renderWork();
    }),
  );
  listen('phase', async (el) => {
    const s = session(),
      next = { ...s, phases: { ...s.phases, [areaId]: el.dataset.phase } };
    await store.updateSession(next);
    Object.assign(s, next);
    renderWork();
  });
  listen('add-device', () => openDeviceDialog());
  listen('camera', () => navigate('camera'));
  listen('gallery', () => openGallery(areaId));
  listen('device-photos', (el) => openGallery(areaId, el.dataset.id));
  listen('delete-device', async (el) => {
    const e = list.find((x) => x.id === el.dataset.id);
    if (
      confirm(
        `Xoá “${e.name}” cùng tất cả ảnh gốc và ảnh đóng dấu của thiết bị trong trình duyệt?\nẢnh đã xuất vào thư viện cần xoá riêng.`,
      )
    ) {
      await store.deleteScope(sessionId, [e.id]);
      await refresh();
      renderWork();
    }
  });
  bindGps();
}
function openDeviceDialog() {
  const dialog = $('#device-dialog');
  let chosen = null,
    laneMode = 'unset',
    lanes = [],
    tab = 'primary';
  dialog.innerHTML = `<h2 id="device-title">Thiết bị thực tế</h2><p class="muted">${AREAS[areaId]}</p>
    <div class="catalog-tabs">${button('Trong khu vực', 'catalog-tab', 'pill', `data-tab="primary" aria-pressed="true"`)}${button('Hạng mục liên quan', 'catalog-tab', 'pill', `data-tab="related" aria-pressed="false"`)}${button('Toàn bộ (52)', 'catalog-tab', 'pill', `data-tab="all" aria-pressed="false"`)}</div>
    <div id="catalog-list" class="catalog-list" aria-label="Danh mục thiết bị"></div>
    <label for="device-name">Tên thiết bị cụ thể</label><input id="device-name" maxlength="180" placeholder="Có thể nhập tên và thêm trực tiếp">
    <div class="row between"><p id="chosen-code" class="muted">Chưa chọn hạng mục</p>${button('Bỏ chọn', 'unselect', 'text-button')}</div>
    <p id="lanes-label">Chưa chọn làn</p><div class="lane-options">${button('Không theo làn', 'lane', 'pill', 'data-lane="none" aria-pressed="false"')}${[1, 2, 3, 4].map((n) => button(String(n), 'lane', 'pill', `data-lane="${n}" aria-pressed="false"`)).join('')}${button('Chọn 1, 2', 'lane-pair', 'pill', 'data-lanes="1,2"')}${button('Chọn 3, 4', 'lane-pair', 'pill', 'data-lanes="3,4"')}</div>
    <p class="muted">Chọn theo thực tế, không bị khóa bởi hạng mục hoặc hướng.</p><div class="dialog-actions">${button('Huỷ', 'cancel')}${button('Thêm thiết bị', 'save-device', 'primary', 'disabled')}</div>`;
  const input = $('#device-name'),
    save = dialog.querySelector('[data-action=save-device]');
  const update = () => {
    save.disabled = !(input.value.trim() || chosen) || laneMode === 'unset';
    $('#chosen-code').textContent = chosen ? `Hạng mục: ${chosen.code}` : 'Chưa chọn hạng mục';
    $('#lanes-label').textContent = laneLabel(laneMode, lanes);
    dialog
      .querySelectorAll('[data-action=lane]')
      .forEach((b) =>
        b.setAttribute(
          'aria-pressed',
          String(
            b.dataset.lane === 'none'
              ? laneMode === 'none'
              : lanes.includes(Number(b.dataset.lane)),
          ),
        ),
      );
  };
  const list = () => {
    const items = tab === 'all' ? catalog : catalogForArea(catalog, areaId, tab === 'related');
    $('#catalog-list').innerHTML = items
      .map((i) =>
        button(
          `${esc(i.code)} · ${esc(i.name)}`,
          'catalog-item',
          'catalog-item',
          `data-code="${i.code}" aria-pressed="${chosen?.code === i.code}"`,
        ),
      )
      .join('');
    listen(
      'catalog-item',
      (el) => {
        chosen = catalog.find((i) => i.code === el.dataset.code);
        list();
        update();
      },
      dialog,
    );
  };
  input.addEventListener('input', update);
  listen(
    'catalog-tab',
    (el) => {
      tab = el.dataset.tab;
      dialog
        .querySelectorAll('[data-action=catalog-tab]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      list();
    },
    dialog,
  );
  listen(
    'unselect',
    () => {
      chosen = null;
      list();
      update();
    },
    dialog,
  );
  listen(
    'lane',
    (el) => {
      if (el.dataset.lane === 'none') {
        laneMode = 'none';
        lanes = [];
      } else {
        const n = Number(el.dataset.lane);
        lanes = lanes.includes(n) ? lanes.filter((v) => v !== n) : [...lanes, n];
        laneMode = lanes.length ? 'specific' : 'unset';
      }
      update();
    },
    dialog,
  );
  listen(
    'lane-pair',
    (el) => {
      lanes = el.dataset.lanes.split(',').map(Number);
      laneMode = 'specific';
      update();
    },
    dialog,
  );
  listen('cancel', () => closeDialog(dialog), dialog);
  listen(
    'save-device',
    async () => {
      const e = validateEquipment({
        id: id(),
        sessionId,
        areaId,
        catalogCode: chosen?.code || '',
        name: input.value.trim() || chosen?.name || '',
        laneMode,
        lanes,
      });
      save.disabled = true;
      try {
        await store.addEquipment(e);
        data.equipment.push(e);
        deviceId = e.id;
        closeDialog(dialog);
        renderWork();
      } catch (err) {
        update();
        throw err;
      }
    },
    dialog,
  );
  list();
  update();
  dialogOpen(dialog);
}
async function renderCamera() {
  const e = equipment().find((e) => e.id === deviceId);
  if (!e) {
    navigate('work', { push: false });
    return;
  }
  const generation = ++streamGeneration;
  app.innerHTML = `<h1>${PHASES[phase()]} · ${esc(e.name)}</h1><p class="muted">${AREAS[areaId]} · ${laneLabel(e.laneMode, e.lanes)}</p>
    <div class="camera-view"><video id="camera-video" playsinline autoplay muted aria-label="Hình trực tiếp từ camera"></video><div class="flash"></div><div id="camera-info" class="camera-info">Đang mở camera…</div></div>
    ${gpsHtml()}<p class="capture-status" id="capture-status" role="status">Ảnh lấy ngay khi bấm. Đóng dấu và lưu sau khi đã bắt hình.</p>
    <div class="actions">${button('Mở lại', 'retry-camera')}${button('Chụp ảnh', 'shutter', 'primary shutter', 'disabled')}</div>
    <div id="pending-actions" class="actions" hidden>${button('Thử lưu lại', 'retry-save', 'primary')}${button('Tải ảnh đã đóng dấu', 'download-pending')}</div>`;
  bindGps();
  listen('retry-camera', () => {
    if (!busy && !pending) renderCamera();
  });
  listen('retry-save', () => savePending());
  listen('download-pending', () => {
    if (pending?.photo?.stamped)
      download(pending.photo.stamped, `ETC_chua-luu_${pending.photo.id}.jpg`);
    else toast('Ảnh chưa xử lý xong. Hãy thử lưu lại.');
  });
  // A direct listener keeps frame capture inside the shutter event, without a promise hop.
  $('[data-action=shutter]').addEventListener('click', () => {
    if (busy || pending) return;
    let frame;
    try {
      frame = camera.capture();
    } catch (err) {
      message(err);
      return;
    }
    const photo = {
      id: id(),
      sessionId,
      areaId,
      equipmentId: e.id,
      station: session().station,
      deviceName: e.name,
      catalogCode: e.catalogCode,
      laneMode: e.laneMode,
      lanes: [...e.lanes],
      phase: phase(),
      capturedAt: frame.capturedAt,
      gps: usableGps(gps.gps, frame.capturedAt),
      width: frame.canvas.width,
      height: frame.canvas.height,
    };
    pending = { frame, photo };
    busy = true;
    setCaptureBusy(true);
    const flash = app.querySelector('.flash');
    flash.classList.remove('active');
    void flash.offsetWidth;
    flash.classList.add('active');
    $('#capture-status').textContent =
      'Đã bắt hình — có thể di chuyển điện thoại. Đang đóng dấu và lưu…';
    // Let the visual acknowledgement paint before encoding/drawing starts.
    requestAnimationFrame(() => setTimeout(() => savePending(), 0));
  });
  try {
    const dimensions = await camera.open($('#camera-video'));
    if (generation !== streamGeneration || view !== 'camera') {
      camera.stop();
      return;
    }
    $('#camera-info').textContent =
      `${dimensions.width} × ${dimensions.height} px · độ phân giải trình duyệt cung cấp`;
    $('[data-action=shutter]').disabled = false;
  } catch (err) {
    if (generation === streamGeneration && view === 'camera') {
      $('#camera-info').textContent =
        err.name === 'NotAllowedError'
          ? 'Camera chưa được cấp quyền. Cho phép camera trong cài đặt Safari rồi bấm Mở lại.'
          : err.message;
      camera.stop();
    }
  }
}
function setCaptureBusy(value) {
  busy = value;
  $('#back').disabled = value;
  app
    .querySelectorAll('[data-action=shutter],[data-action=retry-camera],[data-action=retry-save]')
    .forEach((b) => (b.disabled = value));
}
async function savePending() {
  if (!pending) return;
  setCaptureBusy(true);
  try {
    const job = pending,
      { frame, photo } = job;
    if (!photo.original) {
      try {
        photo.original = await frame.original;
      } catch (err) {
        frame.original = import('./watermark.js?v=0.1.1').then((m) => m.canvasBlob(frame.canvas));
        throw err;
      }
    }
    if (!photo.stamped) photo.stamped = await drawStamp(frame.canvas, photo);
    if (!photo.thumbnail) photo.thumbnail = await thumbnail(frame.canvas);
    let saved;
    if (job.saveAttempted) {
      const previous = await store.get('photos', photo.id);
      if (previous) {
        if (
          previous.sessionId !== photo.sessionId ||
          previous.equipmentId !== photo.equipmentId ||
          previous.capturedAt !== photo.capturedAt ||
          previous.original.size !== photo.original.size ||
          previous.stamped.size !== photo.stamped.size
        )
          throw Error(
            'Mã ảnh trùng với ảnh đã lưu. Bản cũ được giữ nguyên; hãy tải ảnh đang chụp ra trước.',
          );
        const { original, stamped, thumbnail, ...metadata } = previous;
        saved = metadata;
      }
    }
    job.saveAttempted = true;
    if (!saved) saved = await store.addPhoto(photo);
    const elapsed = Math.round(performance.now() - frame.frameAt);
    if (!data.photos.some((p) => p.id === saved.id)) data.photos.push(saved);
    frame.canvas.width = 1;
    frame.canvas.height = 1;
    pending = null;
    $('#capture-status').textContent =
      `Đã lưu ${photo.width} × ${photo.height} · ${(elapsed / 1000).toFixed(1)} giây${photo.gps ? '' : ' · Bản nháp: chưa có GPS'}`;
    $('#pending-actions').hidden = true;
    setCaptureBusy(false);
    toast('Đã lưu ảnh trên thiết bị');
  } catch (err) {
    setCaptureBusy(false);
    $('[data-action=shutter]').disabled = true;
    $('[data-action=retry-camera]').disabled = true;
    $('#pending-actions').hidden = false;
    $('#capture-status').textContent =
      'Chưa lưu được. Ảnh vẫn được giữ trong tab này; hãy thử lưu lại.';
    message(err);
  }
}
function openGallery(area = '', device = '') {
  filter = { area, device, phase: '' };
  selectedPhotos.clear();
  galleryLimit = 60;
  return navigate('gallery');
}
function renderGallery() {
  return renderGalleryContents().catch(message);
}
async function renderGalleryContents() {
  freeUrls();
  const devices = data.equipment.filter((e) => e.sessionId === sessionId);
  const list = photos()
    .filter(
      (p) =>
        (!filter.area || p.areaId === filter.area) &&
        (!filter.phase || p.phase === filter.phase) &&
        (!filter.device || p.equipmentId === filter.device),
    )
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  const visible = list.slice(0, galleryLimit);
  app.innerHTML = `<h1>Ảnh đã chụp</h1><div class="filter-grid"><div><label for="area-filter">Khu vực</label><select id="area-filter"><option value="">Tất cả</option>${Object.entries(
    AREAS,
  )
    .map(([k, v]) => `<option value="${k}" ${filter.area === k ? 'selected' : ''}>${v}</option>`)
    .join(
      '',
    )}</select></div><div><label for="phase-filter">Giai đoạn</label><select id="phase-filter"><option value="">Tất cả</option>${Object.entries(
    PHASES,
  )
    .map(([k, v]) => `<option value="${k}" ${filter.phase === k ? 'selected' : ''}>${v}</option>`)
    .join(
      '',
    )}</select></div><div class="all"><label for="device-filter">Thiết bị</label><select id="device-filter"><option value="">Tất cả</option>${devices
    .filter((e) => !filter.area || e.areaId === filter.area)
    .map(
      (e) =>
        `<option value="${e.id}" ${filter.device === e.id ? 'selected' : ''}>${esc(e.name)} · ${laneLabel(e.laneMode, e.lanes)}</option>`,
    )
    .join('')}</select></div></div>
    <div class="row between"><p class="muted">${list.length} ảnh</p>${button('Chọn ảnh đang hiển thị', 'select-all', 'text-button')}</div>
    <div class="photo-grid">${visible.map((p) => `<article class="photo-card"><button class="photo-open" data-action="open-photo" data-id="${p.id}" aria-label="Xem ${esc(p.deviceName)}"><img id="thumb-${p.id}" alt="${esc(p.deviceName)} · ${PHASES[p.phase]}" loading="lazy"></button><label><input type="checkbox" aria-label="Chọn ảnh ${esc(p.deviceName)}" data-photo-id="${p.id}" ${selectedPhotos.has(p.id) ? 'checked' : ''}></label><div class="photo-caption"><strong>${esc(p.deviceName)}</strong>${PHASES[p.phase]} · ${displayTime(p.capturedAt)}<span class="eyebrow">${p.status === 'complete' ? 'Đủ trường' : 'Bản nháp · chưa có GPS'}</span></div></article>`).join('')}</div>
    ${!list.length ? '<p class="empty">Chưa có ảnh trong bộ lọc này.</p>' : ''}${list.length > visible.length ? button('Xem thêm ảnh', 'more', 'wide') : ''}
    <div class="gallery-actions"><p id="selected-count" class="muted"></p><div class="row wrap">${button('Chia sẻ / Lưu ảnh', 'share-selected')}${button('Xuất bộ ảnh ZIP', 'export-selected')}${button('Xoá ảnh đã chọn', 'delete-selected', 'danger')}</div><div id="export-ready"></div></div>`;
  const updateSelected = () => {
    $('#selected-count').textContent = `Đã chọn ${selectedPhotos.size} ảnh`;
    for (const a of ['share-selected', 'export-selected', 'delete-selected'])
      app.querySelector(`[data-action=${a}]`).disabled = !selectedPhotos.size;
  };
  const selectNode = (node) => {
    node.checked
      ? selectedPhotos.add(node.dataset.photoId)
      : selectedPhotos.delete(node.dataset.photoId);
    updateSelected();
  };
  app
    .querySelectorAll('[data-photo-id]')
    .forEach((node) => node.addEventListener('change', () => selectNode(node)));
  for (const [key, selector] of [
    ['area', '#area-filter'],
    ['phase', '#phase-filter'],
    ['device', '#device-filter'],
  ])
    $(selector).addEventListener('change', (event) => {
      filter[key] = event.target.value;
      if (key === 'area') filter.device = '';
      selectedPhotos.clear();
      galleryLimit = 60;
      renderGallery();
    });
  listen('select-all', () => {
    const all = visible.every((p) => selectedPhotos.has(p.id));
    visible.forEach((p) => (all ? selectedPhotos.delete(p.id) : selectedPhotos.add(p.id)));
    app
      .querySelectorAll('[data-photo-id]')
      .forEach((n) => (n.checked = selectedPhotos.has(n.dataset.photoId)));
    updateSelected();
  });
  listen('more', () => {
    galleryLimit += 60;
    renderGallery();
  });
  listen('open-photo', (el) => openPhoto(el.dataset.id));
  listen('delete-selected', async () => {
    const ids = [...selectedPhotos];
    if (
      confirm(
        `Xoá ${ids.length} ảnh đã chọn, gồm ảnh gốc và ảnh đóng dấu trong trình duyệt?\nWeb không thể xoá các bản đã lưu vào thư viện iPhone.`,
      )
    ) {
      await store.deletePhotos(ids);
      selectedPhotos.clear();
      await refresh();
      renderGallery();
    }
  });
  listen('share-selected', async () => {
    const ids = [...selectedPhotos];
    if (ids.length === 1) {
      await openPhoto(ids[0]);
      return;
    }
    if (ids.length > 20) {
      toast('Chia sẻ tối đa 20 ảnh mỗi lần. Với bộ lớn, dùng Xuất bộ ảnh ZIP.');
      return;
    }
    const loaded = await Promise.all(ids.map((i) => store.get('photos', i)));
    openShareDialog(loaded);
  });
  listen('export-selected', async (el) => {
    const ids = [...selectedPhotos];
    el.disabled = true;
    el.textContent = 'Đang chuẩn bị…';
    try {
      const loaded = [];
      for (const i of ids) loaded.push(await store.get('photos', i));
      const blob = await exportBundle(loaded),
        href = url(blob);
      $('#export-ready').innerHTML =
        `<p><a class="download-link" href="${href}" download="ETC_bo-anh_${Date.now()}.zip">Tải ZIP (${(blob.size / 1024 / 1024).toFixed(1)} MB) — ảnh gốc, ảnh đóng dấu và thông tin</a></p>`;
    } finally {
      el.disabled = false;
      el.textContent = 'Xuất bộ ảnh ZIP';
    }
  });
  updateSelected();
  // Load thumbnails progressively; the home/work views never load original photo blobs.
  for (const p of visible) {
    if (view !== 'gallery') break;
    const photo = await store.get('photos', p.id),
      node = $(`#thumb-${p.id}`);
    if (node && photo) node.src = url(photo.thumbnail || photo.stamped);
  }
}
async function openPhoto(photoId) {
  const p = await store.get('photos', photoId);
  if (!p) return;
  const dialog = $('#photo-dialog'),
    imageUrl = URL.createObjectURL(p.stamped),
    file = photoFile(p);
  dialog.innerHTML = `<h2>${esc(p.deviceName)} · ${PHASES[p.phase]}</h2><img src="${imageUrl}" alt="Ảnh đã đóng dấu"><p class="muted">${p.width} × ${p.height} px · ${displayTime(p.capturedAt)}</p><p class="muted">Trên iPhone: Chia sẻ / Lưu ảnh → Lưu hình ảnh. Nếu không có, nhấn giữ ảnh để lưu.</p><div class="row wrap">${button('Chia sẻ / Lưu ảnh', 'share-file', 'primary')}${button('Tải JPEG', 'download-file')}${button('Đóng', 'close-photo')}</div>`;
  // Prepared File keeps navigator.share within the actual tap's user activation.
  dialog
    .querySelector('[data-action=share-file]')
    .addEventListener('click', () => shareFiles([file]));
  listen('download-file', () => download(p.stamped, file.name), dialog);
  listen('close-photo', () => closeDialog(dialog), dialog);
  dialog.addEventListener('close', () => URL.revokeObjectURL(imageUrl), { once: true });
  dialogOpen(dialog);
}
function openShareDialog(photos) {
  const dialog = $('#photo-dialog'),
    files = photos.filter(Boolean).map(photoFile);
  dialog.innerHTML = `<h2>Chia sẻ ${files.length} ảnh</h2><p>Chọn Lưu hình ảnh trong bảng chia sẻ của iPhone.</p><div class="actions">${button('Đóng', 'close-photo')}${button('Chia sẻ / Lưu ảnh', 'share-files', 'primary')}</div>`;
  dialog
    .querySelector('[data-action=share-files]')
    .addEventListener('click', () => shareFiles(files));
  listen('close-photo', () => closeDialog(dialog), dialog);
  dialogOpen(dialog);
}
function shareFiles(files) {
  if (navigator.share && navigator.canShare?.({ files }))
    navigator.share({ files }).catch((err) => {
      if (err.name !== 'AbortError') message(err);
    });
  else toast('Trình duyệt chưa hỗ trợ chia sẻ ảnh. Dùng Tải JPEG hoặc Xuất bộ ảnh ZIP.');
}
async function back() {
  if (view === 'camera') await navigate('work', { push: false });
  else if (view === 'work') await navigate('areas', { push: false });
  else if (view === 'gallery') await navigate(areaId ? 'work' : 'areas', { push: false });
  else if (view === 'areas') await navigate('home', { push: false });
}
$('#back').addEventListener('click', () => back().catch(message));
$('#help').addEventListener('click', () => dialogOpen($('#help-dialog')));
window.addEventListener('popstate', () => {
  if (view !== 'home') back().catch(message);
});
window.addEventListener('beforeunload', (event) => {
  if (busy || pending) {
    event.preventDefault();
    event.returnValue = '';
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    gps.stop();
    if (!busy && !pending) {
      streamGeneration++;
      camera.stop();
    }
  } else {
    gps.start();
    store.get('settings', 'lastStation').catch(message);
    if (view === 'camera' && !busy && !pending) renderCamera().catch(message);
  }
});
window.addEventListener('pagehide', () => {
  gps.stop();
  camera.stop();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    gps.start();
    store.get('settings', 'lastStation').catch(message);
    if (view === 'camera' && !busy && !pending) renderCamera().catch(message);
  }
});
async function installOffline() {
  if (!('serviceWorker' in navigator)) return;
  let timer;
  try {
    const r = await navigator.serviceWorker.register('./sw.js?v=0.1.1', { updateViaCache: 'none' });
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Chưa sẵn sàng ngoại tuyến')), 12000);
      }),
    ]);
    offlineReady = true;
    const n = $('#offline-state');
    if (n) n.textContent = 'Sẵn sàng ngoại tuyến';
    r.addEventListener('updatefound', () => {
      const w = r.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller)
          toast('Có bản cập nhật. Đóng các tab ETC rồi mở lại sau khi lưu ảnh.');
      });
    });
  } catch {
    const n = $('#offline-state');
    if (n) n.textContent = 'Chưa lưu được ứng dụng ngoại tuyến. Cần mạng để mở lại.';
  } finally {
    clearTimeout(timer);
  }
}
async function start() {
  try {
    const [groups, p] = await Promise.all(
      ['catalog.json', 'stations.json'].map(async (name) => {
        const r = await fetch(`./${name}`);
        if (!r.ok) throw Error('Không tải được danh mục.');
        return r.json();
      }),
    );
    catalog = parseCatalog(groups);
    profiles = p;
    await store.open();
    await refresh();
    render();
    gps.start();
    installOffline();
  } catch (err) {
    app.innerHTML = `<h1>Chưa mở được ứng dụng</h1><p class="error">${esc(storageMessage(err))}</p><p>Dữ liệu cũ được giữ nguyên. Nếu đang mở trong Zalo/Messenger, hãy chọn mở bằng Safari.</p>${button('Thử mở lại', 'retry-start', 'primary')}`;
    listen('retry-start', () => start());
  }
}
start();
