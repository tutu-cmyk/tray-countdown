'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');

function buildAlarmWav() {
  const SAMPLE_RATE = 22050;
  const total = Math.round(SAMPLE_RATE * 1.2);
  const fade = Math.round(SAMPLE_RATE * 0.01);
  const lead = Math.round(SAMPLE_RATE * 0.12);
  const beepLen = Math.round(SAMPLE_RATE * 0.18);
  const gap = Math.round(SAMPLE_RATE * 0.1);
  const samples = new Int16Array(total);

  const beep = (start, freq) => {
    for (let i = 0; i < beepLen; i += 1) {
      let gain = 1;
      if (i < fade) gain = i / fade;
      else if (i >= beepLen - fade) gain = (beepLen - 1 - i) / fade;
      samples[start + i] = Math.round(0.55 * gain * 32767 * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE));
    }
  };

  // 首尾留静音且音头音尾淡入淡出，保证 audio.loop 循环边界处无爆音
  beep(lead, 880);
  beep(lead + beepLen + gap, 660);

  const dataSize = total * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < total; i += 1) buf.writeInt16LE(samples[i], 44 + i * 2);
  return buf;
}

// 不用 zlib.crc32：engines 声明 node >= 20，该 API 仅较新版本才有
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderClockIcon(size, rgb) {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.45;
  const handHalfWidth = (size * 0.065) / 2;
  const shortLen = radius * 0.5;
  const longLen = radius * 0.68;
  const SS = 4;
  const out = Buffer.alloc(size * size * 4);

  const inHand = (px, py, ex, ey) => {
    const dx = ex - cx;
    const dy = ey - cy;
    let t = ((px - cx) * dx + (py - cy) * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = px - (cx + t * dx);
    const qy = py - (cy + t * dy);
    return qx * qx + qy * qy <= handHalfWidth * handHalfWidth;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let white = 0;
      let colored = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          if (inHand(px, py, cx, cy - shortLen) || inHand(px, py, cx + longLen, cy)) {
            white += 1;
          } else if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= radius * radius) {
            colored += 1;
          }
        }
      }
      const covered = white + colored;
      if (covered === 0) continue;
      const idx = (y * size + x) * 4;
      out[idx] = Math.round((255 * white + rgb[0] * colored) / covered);
      out[idx + 1] = Math.round((255 * white + rgb[1] * colored) / covered);
      out[idx + 2] = Math.round((255 * white + rgb[2] * colored) / covered);
      out[idx + 3] = Math.round((covered / (SS * SS)) * 255);
    }
  }
  return out;
}

function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const outputs = [
    ['alarm.wav', buildAlarmWav()],
    ['tray-normal.png', encodePng(32, 32, renderClockIcon(32, [0x25, 0x63, 0xeb]))],
    ['tray-alert.png', encodePng(32, 32, renderClockIcon(32, [0xdc, 0x26, 0x26]))],
    ['icon.png', encodePng(256, 256, renderClockIcon(256, [0x25, 0x63, 0xeb]))],
  ];
  for (const [name, data] of outputs) {
    const file = path.join(ASSETS_DIR, name);
    fs.writeFileSync(file, data);
    console.log(`${file} (${data.length} bytes)`);
  }
}

main();
