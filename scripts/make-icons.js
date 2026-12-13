// 依存パッケージなしで、拡張機能のアイコン PNG を生成する。
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

// 単位正方形上の角丸長方形（x, y, w, h, r）と色。配列のあとのものほど手前に描く。
// 図柄: ウィンドウの枠（タブバーに色付きのタブグループ）と、保存したセットの一覧。
// 128px のとき周囲に 16px の余白が残るよう、0.125〜0.875 の範囲に収める。
const GREY = [95, 99, 104];
const shapes = [
  { x: 0.125, y: 0.16, w: 0.75, h: 0.68, r: 0.1, c: GREY },
  { x: 0.165, y: 0.31, w: 0.67, h: 0.49, r: 0.05, c: [255, 255, 255] },
  // タブバーのタブグループ
  { x: 0.18, y: 0.195, w: 0.2, h: 0.08, r: 0.035, c: [138, 180, 248] },
  { x: 0.4, y: 0.195, w: 0.2, h: 0.08, r: 0.035, c: [129, 201, 149] },
  { x: 0.62, y: 0.195, w: 0.14, h: 0.08, r: 0.035, c: [253, 214, 99] },
  // 保存したセットの一覧
  { x: 0.22, y: 0.37, w: 0.56, h: 0.1, r: 0.05, c: [26, 115, 232] },
  { x: 0.22, y: 0.51, w: 0.56, h: 0.1, r: 0.05, c: [24, 128, 56] },
  { x: 0.22, y: 0.65, w: 0.38, h: 0.1, r: 0.05, c: [249, 171, 0] },
];

function inside(s, px, py) {
  if (px < s.x || px > s.x + s.w || py < s.y || py > s.y + s.h) return false;
  const cx = Math.min(Math.max(px, s.x + s.r), s.x + s.w - s.r);
  const cy = Math.min(Math.max(py, s.y + s.r), s.y + s.h - s.r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= s.r ** 2 + 1e-9;
}

function png(size) {
  const ss = 4; // スーパーサンプリング
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = (x + (sx + 0.5) / ss) / size;
          const py = (y + (sy + 0.5) / ss) / size;
          for (let i = shapes.length - 1; i >= 0; i--) {
            if (inside(shapes[i], px, py)) {
              r += shapes[i].c[0]; g += shapes[i].c[1]; b += shapes[i].c[2]; a += 255;
              break;
            }
          }
        }
      }
      const n = ss * ss;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const cov = a / 255;
      raw[o] = cov ? Math.round(r / cov) : 0;
      raw[o + 1] = cov ? Math.round(g / cov) : 0;
      raw[o + 2] = cov ? Math.round(b / cov) : 0;
      raw[o + 3] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const s of [16, 32, 48, 128]) writeFileSync(new URL(`../icons/icon${s}.png`, import.meta.url), png(s));
console.log('icons written');
