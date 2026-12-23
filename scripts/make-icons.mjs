// Generates the toolbar icons (blue rounded square with a white "G") without extra dependencies.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

function icon(size) {
  const S = 4; // supersampling
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let bg = 0, fg = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const u = (x + (sx + 0.5) / S) / size, v = (y + (sy + 0.5) / S) / size;
          // rounded square
          const r = 0.22, dx = Math.max(r - u, 0, u - (1 - r)), dy = Math.max(r - v, 0, v - (1 - r));
          if (dx * dx + dy * dy > r * r) continue;
          bg++;
          // "G": ring with an opening top-right + inner bar
          const cx = u - 0.5, cy = v - 0.5, d = Math.hypot(cx, cy), a = Math.atan2(cy, cx);
          const ring = d > 0.2 && d < 0.32 && !(a > -0.95 && a < 0.05);
          const bar = v > 0.47 && v < 0.58 && u > 0.5 && u < 0.82;
          const stem = u > 0.71 && u < 0.82 && v > 0.47 && v < 0.78 && d < 0.33;
          if (ring || bar || stem) fg++;
        }
      const i = (y * size + x) * 4, n = S * S, a = bg / n, f = bg ? fg / bg : 0;
      px[i] = Math.round(0x4b + (255 - 0x4b) * f);
      px[i + 1] = Math.round(0x5b + (255 - 0x5b) * f);
      px[i + 2] = Math.round(0xf5 + (255 - 0xf5) * f);
      px[i + 3] = Math.round(255 * a);
    }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync("public/icons", { recursive: true });
for (const s of [16, 48, 128]) writeFileSync(`public/icons/icon${s}.png`, icon(s));
console.log("icons written");
