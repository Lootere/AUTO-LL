import zlib from 'node:zlib';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid, deterministic PNG image buffer representing an official
 * LL Exam completion confirmation screenshot for seeded preview verification.
 */
export function generateSampleScreenshotPng(): Buffer {
  const width = 420;
  const height = 240;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const isBorder = x < 8 || x >= width - 8 || y < 8 || y >= height - 8;
      const isHeader = y >= 8 && y < 56 && x >= 8 && x < width - 8;
      const isBadge = y >= 88 && y < 136 && x >= 40 && x < width - 40;
      const isLine1 = y >= 158 && y < 168 && x >= 40 && x < 260;
      const isLine2 = y >= 180 && y < 190 && x >= 40 && x < 320;

      if (isBorder) {
        raw[idx] = 37;
        raw[idx + 1] = 99;
        raw[idx + 2] = 235;
        raw[idx + 3] = 255;
      } else if (isHeader) {
        raw[idx] = 15;
        raw[idx + 1] = 35;
        raw[idx + 2] = 71;
        raw[idx + 3] = 255;
      } else if (isBadge) {
        raw[idx] = 22;
        raw[idx + 1] = 163;
        raw[idx + 2] = 74;
        raw[idx + 3] = 255;
      } else if (isLine1 || isLine2) {
        raw[idx] = 148;
        raw[idx + 1] = 163;
        raw[idx + 2] = 184;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 11;
        raw[idx + 1] = 18;
        raw[idx + 2] = 34;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
