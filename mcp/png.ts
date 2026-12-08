// A tiny PNG encoder for the CHIP-8 screen, with Node's built-in zlib (no dependency).
import { crc32, deflateSync } from "node:zlib";

const ON = [0xff, 0xb0, 0x00]; // the page's amber
const OFF = [0x1b, 0x14, 0x08]; // the page's background

/** The screen (1 = lit, row by row) as a PNG, each CHIP-8 pixel drawn as a `scale` × `scale` square. */
export function screenToPng(display: Uint8Array, width: number, height: number, scale = 8): Buffer {
  const w = width * scale;
  const h = height * scale;
  // Each row: filter byte 0 (none), then RGB pixels.
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const rowStart = y * (1 + w * 3);
    for (let x = 0; x < w; x++) {
      const color = display[Math.floor(y / scale) * width + Math.floor(x / scale)] ? ON : OFF;
      raw.set(color, rowStart + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A PNG chunk: length, type, data, then a CRC of type + data. */
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}
