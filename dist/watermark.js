import { stampLines } from './domain.js?v=0.1.1';
export function wrapLines(context, lines, maxWidth) {
  const result = [];
  for (const text of lines) {
    let line = '';
    for (const word of text.split(/\s+/u)) {
      if (context.measureText(`${line} ${word}`.trim()).width <= maxWidth) {
        line = `${line} ${word}`.trim();
        continue;
      }
      if (line) {
        result.push(line);
        line = '';
      }
      // A user can enter a long label without spaces. Never clip it off the photo.
      for (const char of word) {
        if (line && context.measureText(line + char).width > maxWidth) {
          result.push(line);
          line = '';
        }
        line += char;
      }
    }
    if (line) result.push(line);
  }
  return result;
}
export function stampLayout(ctx, photo, width, height) {
  const padding = Math.max(2, width * 0.025),
    maxWidth = width - 4 * padding;
  let fontSize = Math.max(4, width * 0.027),
    lines;
  for (let i = 0; i < 60; i++) {
    ctx.font = `${fontSize}px ETCText, Arial, sans-serif`;
    lines = wrapLines(ctx, stampLines(photo), maxWidth);
    if (lines.length * fontSize * 1.25 + 2 * padding <= height * 0.65) break;
    fontSize *= 0.9;
  }
  const lineHeight = fontSize * 1.25,
    boxHeight = lines.length * lineHeight + 2 * padding;
  return {
    padding,
    fontSize,
    lines,
    lineHeight,
    boxHeight,
    top: Math.max(0, height - padding - boxHeight),
  };
}
export const canvasBlob = (canvas, type = 'image/jpeg', quality = 1) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Không mã hoá được ảnh.'))), type, quality),
  );
const stampedCanvases = new WeakMap();
export async function drawStamp(canvas, photo) {
  // A failed JPEG encode can be retried without drawing the 30% background twice.
  if (stampedCanvases.get(canvas) === photo.id) return canvasBlob(canvas);
  if (document.fonts) await document.fonts.load('16px ETCText');
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  const l = stampLayout(ctx, photo, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.fillRect(l.padding, l.top, w - 2 * l.padding, l.boxHeight);
  ctx.font = `${l.fontSize}px ETCText, Arial, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = l.fontSize * 0.07;
  l.lines.forEach((line, i) =>
    ctx.fillText(line, 2 * l.padding, l.top + l.padding + i * l.lineHeight),
  );
  ctx.shadowBlur = 0;
  stampedCanvases.set(canvas, photo.id);
  return canvasBlob(canvas);
}
export async function thumbnail(canvas) {
  const small = document.createElement('canvas');
  small.width = 240;
  small.height = Math.max(1, Math.round((canvas.height * 240) / canvas.width));
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  return canvasBlob(small, 'image/jpeg', 0.75);
}
