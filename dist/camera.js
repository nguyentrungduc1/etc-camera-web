import { canvasBlob } from './watermark.js?v=0.1.1';
export class Camera {
  async open(video) {
    this.stop();
    const generation = this.generation;
    if (!globalThis.isSecureContext)
      throw Error('Camera cần đường dẫn HTTPS. Hãy mở link bằng Safari.');
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('Trình duyệt không hỗ trợ camera. Hãy mở bằng Safari hoặc Chrome.');
    let expired = false,
      timer;
    const requested = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 4096 },
        height: { ideal: 3072 },
      },
    });
    requested.then(
      (stream) => {
        if (expired || generation !== this.generation) stream.getTracks().forEach((t) => t.stop());
      },
      () => {},
    );
    let stream;
    try {
      stream = await Promise.race([
        requested,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(Error('Chưa mở được camera. Hãy cho phép camera trong Safari rồi thử mở lại.'));
          }, 20000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (generation !== this.generation) throw Error('Đã rời camera.');
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    try {
      const c = track.getCapabilities?.();
      if (c?.width?.max && c?.height?.max)
        await track.applyConstraints({
          width: { ideal: c.width.max },
          height: { ideal: c.height.max },
        });
    } catch {
      /* Keep the successfully negotiated stream. */
    }
    if (generation !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      throw Error('Đã rời camera.');
    }
    video.srcObject = stream;
    await video.play();
    if (!video.videoWidth)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          video.removeEventListener('loadeddata', ready);
          reject(Error('Camera chưa có hình. Hãy thử mở lại.'));
        }, 10000);
        function ready() {
          clearTimeout(timer);
          resolve();
        }
        video.addEventListener('loadeddata', ready, { once: true });
      });
    if (generation !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      throw Error('Đã rời camera.');
    }
    this.video = video;
    this.track = track;
    return { width: video.videoWidth, height: video.videoHeight };
  }
  capture() {
    // Copy the frame synchronously in the shutter event, before any GPS/encoding/storage await.
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) throw Error('Camera chưa sẵn sàng.');
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d', { alpha: false }).drawImage(v, 0, 0, canvas.width, canvas.height);
    const original = canvasBlob(canvas);
    return { canvas, original, capturedAt: new Date().toISOString(), frameAt: performance.now() };
  }
  stop() {
    this.generation = (this.generation || 0) + 1;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video = null;
    this.track = null;
  }
}
export class LocationCache {
  constructor(onChange = () => {}) {
    this.onChange = onChange;
    this.gps = null;
    this.message = 'Đang lấy GPS…';
    this.watch = null;
  }
  start() {
    if (this.watch !== null) return;
    if (!navigator.geolocation) {
      this.message = 'Trình duyệt không hỗ trợ GPS';
      this.onChange();
      return;
    }
    try {
      this.watch = navigator.geolocation.watchPosition(
        (p) => {
          this.gps = {
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            accuracy: p.coords.accuracy,
            timestamp: p.timestamp,
          };
          this.message = '';
          this.onChange();
        },
        (e) => {
          this.message = e.code === 1 ? 'Chưa được cấp quyền GPS' : 'Chưa lấy được GPS';
          this.onChange();
        },
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 },
      );
    } catch {
      this.message = 'Trình duyệt không cho phép lấy GPS';
      this.onChange();
    }
  }
  retry() {
    this.stop();
    this.start();
  }
  stop() {
    if (this.watch !== null) navigator.geolocation?.clearWatch(this.watch);
    this.watch = null;
  }
}
