// Draws Daybook's icon (a pine tile with ledger lines and the logo's warm dot)
// and writes public/daybook.ico with 16, 32, 48 and 256 px images.
// Run once after changing the design: node scripts/make-icon.js
import fs from 'node:fs';
import zlib from 'node:zlib';

const PINE = [47, 106, 100];
const LINEN = [251, 248, 242];
const SAND = [232, 196, 140];
const SAMPLES = 4; // per axis, for smooth edges

// Shapes in a 0..1 square. Each returns true when the point is inside.
function insideRoundedSquare(x, y) {
  const r = 0.22;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function insideCapsule(x, y, x1, x2, cy, half) {
  const cx = Math.min(Math.max(x, x1), x2);
  return (x - cx) ** 2 + (y - cy) ** 2 <= half * half;
}

// Later layers paint over earlier ones.
const LAYERS = [
  { color: PINE, inside: insideRoundedSquare },
  { color: LINEN, inside: (x, y) => insideCapsule(x, y, 0.27, 0.73, 0.33, 0.045) },
  { color: LINEN, inside: (x, y) => insideCapsule(x, y, 0.27, 0.73, 0.5, 0.045) },
  { color: LINEN, inside: (x, y) => insideCapsule(x, y, 0.27, 0.5, 0.67, 0.045) },
  { color: SAND, inside: (x, y) => (x - 0.7) ** 2 + (y - 0.67) ** 2 <= 0.075 ** 2 },
];

function render(size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const x = (px + (sx + 0.5) / SAMPLES) / size;
          const y = (py + (sy + 0.5) / SAMPLES) / size;
          let color = null;
          for (const layer of LAYERS) {
            if (layer.inside(x, y)) {
              color = layer.color;
            }
          }
          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            a += 1;
          }
        }
      }
      const i = (py * size + px) * 4;
      if (a > 0) {
        pixels[i] = Math.round(r / a);
        pixels[i + 1] = Math.round(g / a);
        pixels[i + 2] = Math.round(b / a);
      }
      pixels[i + 3] = Math.round((a / (SAMPLES * SAMPLES)) * 255);
    }
  }
  return pixels;
}

// ---- minimal PNG writer ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size) {
  const pixels = render(size);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    rows[y * (size * 4 + 1)] = 0; // filter: none
    pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- ICO container holding PNG images (Windows Vista and later) ----

function ico(sizes) {
  const images = sizes.map(png);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map((image, index) => {
    const size = sizes[index];
    const entry = Buffer.alloc(16);
    entry[0] = size === 256 ? 0 : size; // 0 means 256
    entry[1] = size === 256 ? 0 : size;
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(image.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += image.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images]);
}

const out = new URL('../public/daybook.ico', import.meta.url);
fs.writeFileSync(out, ico([16, 32, 48, 256]));
console.log('wrote public/daybook.ico');
