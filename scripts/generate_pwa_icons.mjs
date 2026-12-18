import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawSnow5Icon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const padScale = maskable ? 0.72 : 0.88;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const idx = (y * size + x) * 4;

      // Deep alpine night gradient background
      let r = Math.round(16 + (u + v) * 14);
      let g = Math.round(27 + (u + v) * 26);
      let b = Math.round(41 + (u + v) * 38);
      let a = 255;

      if (!maskable) {
        const rad = 0.21;
        const cx = Math.max(rad, Math.min(1 - rad, u));
        const cy = Math.max(rad, Math.min(1 - rad, v));
        const dist = Math.hypot(u - cx, v - cy);
        if (dist > rad) a = 0;
      }

      // Normalize coordinates inside safe zone
      const nu = (u - 0.5) / padScale + 0.5;
      const nv = (v - 0.5) / padScale + 0.5;

      // Left peak (Bucegi) & Right peak (Ciucas)
      const peak1Y = 0.36 + Math.abs(nu - 0.33) * 1.45;
      const peak2Y = 0.28 + Math.abs(nu - 0.65) * 1.38;
      const mtnY = Math.min(peak1Y, peak2Y);

      if (nv >= mtnY && nv <= 0.80 && nu >= 0.06 && nu <= 0.94) {
        const snowCap = nv < mtnY + 0.14;
        if (snowCap) {
          r = 246;
          g = 250;
          b = 255;
        } else {
          const shade = nu < 0.5 ? 1.0 : 0.84;
          r = Math.round(128 * shade);
          g = Math.round(150 * shade);
          b = Math.round(176 * shade);
        }
      }

      // Stylized ice crystal star at top center
      const sx = nu - 0.5;
      const sy = nv - 0.20;
      const distC = Math.hypot(sx, sy);
      if (distC < 0.11) {
        const ang = Math.atan2(sy, sx);
        const arm = Math.abs(Math.sin(ang * 3));
        if (arm < 0.22 || distC < 0.025) {
          r = distC < 0.025 ? 224 : 132;
          g = distC < 0.025 ? 175 : 201;
          b = distC < 0.025 ? 120 : 251;
        }
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return encodePng(size, size, buf);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-192x192.png'), drawSnow5Icon(192, false));
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-512x512.png'), drawSnow5Icon(512, false));
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'), drawSnow5Icon(512, true));
fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), drawSnow5Icon(180, true));
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-512x512.png'), drawSnow5Icon(512, false));
console.log('Generated PNG PWA icons in /public');
