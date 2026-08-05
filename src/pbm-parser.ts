/**
 * PBM (Portable Bitmap) parser for potrace-wasm.
 *
 * Supports P1 (ASCII) and P4 (binary) formats only.
 * Converts PBM raster data into potrace bitmap format:
 *   - potrace_word = 32-bit unsigned (4 bytes on WASM32)
 *   - Each row has dy = ceil(width / 32) words
 *   - Bits packed MSB first within each word
 *   - Row data is stored in big-endian byte order
 */

export interface PbmData {
  readonly width: number;
  readonly height: number;
  /** Raw bitmap in potrace format: dy words × height rows × 4 bytes/word */
  readonly data: Uint8Array;
}

/** Maximum allowed dimension (width or height) to prevent OOM from absurd values. */
const MAX_DIM = 65535;

/** Skip whitespace and # comments starting at `pos` in `buf`. Returns new pos. */
function skipWhitespaceAndComments(buf: Uint8Array, pos: number): number {
  let i = pos;
  while (i < buf.length) {
    // Skip horizontal whitespace / newlines
    if (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0a || buf[i] === 0x0d) {
      i++;
      continue;
    }
    // Skip comment to end of line
    if (buf[i] === 0x23 /* '#' */) {
      while (i < buf.length && buf[i] !== 0x0a) {
        i++;
      }
      // Skip the newline itself
      if (i < buf.length) i++;
      continue;
    }
    break;
  }
  return i;
}

/** Read a positive integer token from `buf` starting at `pos`.
 *  Advances past the integer and trailing whitespace/comments.
 *  Returns [value, newPos]. */
function readPositiveInt(buf: Uint8Array, pos: number): [value: number, newPos: number] {
  let i = skipWhitespaceAndComments(buf, pos);
  if (i >= buf.length || buf[i] < 0x30 || buf[i] > 0x39) {
    throw new Error(`PBM parse error: expected digit at byte offset ${i}`);
  }
  let value = 0;
  while (i < buf.length && buf[i] >= 0x30 && buf[i] <= 0x39) {
    value = value * 10 + (buf[i] - 0x30);
    i++;
  }
  return [value, i];
}

/** Validate magic number and return the format type (1 or 4). */
function parseMagic(buf: Uint8Array): { format: 1 | 4; pos: number } {
  if (buf.length < 2) {
    throw new Error("PBM parse error: file too short to contain magic number");
  }
  if (buf[0] !== 0x50 /* 'P' */) {
    throw new Error(`PBM parse error: invalid magic byte, expected 'P' but got 0x${buf[0].toString(16)}`);
  }
  const second = buf[1];
  if (second === 0x31 /* '1' */) return { format: 1, pos: 2 };
  if (second === 0x34 /* '4' */) return { format: 4, pos: 2 };
  if (second === 0x32 || second === 0x33 || second === 0x35 || second === 0x36) {
    throw new Error(
      `PBM parse error: P${String.fromCharCode(second)} format is not supported (only P1 and P4)`
    );
  }
  throw new Error(
    `PBM parse error: invalid magic number P${String.fromCharCode(second)}`
  );
}

/**
 * Pack a single P1 ASCII row into potrace 32-bit words (big-endian byte order).
 *
 * `pixels` is an array of 0/1 values for one row (length = width).
 * PBM convention: 1 = black (foreground), 0 = white (background).
 * potrace convention: same — bit set = foreground pixel.
 *
 * Each word is written as 4 bytes in big-endian order:
 *   byte 0 = bits 31..24, byte 1 = bits 23..16, byte 2 = bits 15..8, byte 3 = bits 7..0.
 */
function packP1Row(pixels: number[], width: number, dy: number): Uint8Array {
  const rowBytes = new Uint8Array(dy * 4);
  const rowView = new DataView(rowBytes.buffer, rowBytes.byteOffset, dy * 4);
  for (let col = 0; col < width; col++) {
    if (pixels[col] === 1) {
      const wordIdx = col >> 5; // col / 32
      const bitIdx = 31 - (col & 31); // MSB first within word
      // Read current word, set bit, write back in little-endian
      const wordOffset = wordIdx * 4;
      let word = rowView.getUint32(wordOffset, true); // little-endian read
      word |= (1 << bitIdx);
      rowView.setUint32(wordOffset, word, true); // little-endian write
    }
  }
  return rowBytes;
}

/**
 * Pack a single P4 binary row into potrace 32-bit words (big-endian byte order).
 *
 * `rowBuf` contains the raw P4 bytes for one row:
 *   ceil(width / 8) bytes, MSB first, padded to byte boundary.
 */
function packP4Row(rowBuf: Uint8Array, width: number, dy: number): Uint8Array {
  const rowBytes = new Uint8Array(dy * 4);
  const rowView = new DataView(rowBytes.buffer, rowBytes.byteOffset, dy * 4);
  const bytesPerRow = Math.ceil(width / 8);

  for (let byteIdx = 0; byteIdx < bytesPerRow; byteIdx++) {
    const srcByte = rowBuf[byteIdx];
    for (let bit = 0; bit < 8; bit++) {
      const col = byteIdx * 8 + bit;
      if (col >= width) break;
      const pixelSet = (srcByte & (0x80 >> bit)) !== 0;

      if (pixelSet) {
        const wordIdx = col >> 5;
        const bitIdx = 31 - (col & 31);
        const wordOffset = wordIdx * 4;
        let word = rowView.getUint32(wordOffset, true);
        word |= (1 << bitIdx);
        rowView.setUint32(wordOffset, word, true);
      }
    }
  }
  return rowBytes;
}

/** Parse P1 (ASCII) format: after header, read whitespace-separated 0/1 values. */
function parseP1(buf: Uint8Array, pos: number, width: number, height: number): Uint8Array {
  const dy = Math.ceil(width / 32);
  const totalWords = dy * height;
  const data = new Uint8Array(totalWords * 4);

  let readPos = pos;
  const totalPixels = width * height;
  const pixels: number[] = new Array(width);

  for (let row = 0; row < height; row++) {
    // Collect one row of pixel values
    for (let col = 0; col < width; col++) {
      readPos = skipWhitespaceAndComments(buf, readPos);
      if (readPos >= buf.length) {
        throw new Error(`PBM parse error: truncated P1 data, expected ${totalPixels} pixel values but only found ${row * width + col}`);
      }
      const ch = buf[readPos];
      if (ch === 0x30 /* '0' */) {
        pixels[col] = 0;
      } else if (ch === 0x31 /* '1' */) {
        pixels[col] = 1;
      } else {
        throw new Error(
          `PBM parse error: invalid P1 pixel value 0x${ch.toString(16)} at byte offset ${readPos}, expected '0' or '1'`
        );
      }
      readPos++;
    }

    const rowBytes = packP1Row(pixels, width, dy);
    data.set(rowBytes, row * dy * 4);
  }

  return data;
}

/** Parse P4 (binary) format: after header, read raw binary raster data. */
function parseP4(buf: Uint8Array, pos: number, width: number, height: number): Uint8Array {
  const dy = Math.ceil(width / 32);
  const totalWords = dy * height;
  const data = new Uint8Array(totalWords * 4);
  const bytesPerRow = Math.ceil(width / 8);
  const expectedRasterBytes = bytesPerRow * height;

  const rasterStart = skipWhitespaceAndComments(buf, pos);
  // For P4, after the header whitespace/comments, there's exactly one whitespace
  // character before the binary data. But skipWhitespaceAndComments already
  // consumed past all whitespace. We need to back up by one whitespace char
  // because the P4 spec requires exactly one whitespace separator between
  // the height value and the raster data.
  // Actually, the standard says: after the header (magic + whitespace +
  // width + whitespace + height + single_whitespace_char), the binary data
  // starts. Since readPositiveInt already consumed digits but not the
  // trailing whitespace, we use skipWhitespaceAndComments which will skip
  // that whitespace. But we need exactly one byte of whitespace before
  // binary data — skipWhitespaceAndComments correctly handles this.

  if (rasterStart + expectedRasterBytes > buf.length) {
    throw new Error(
      `PBM parse error: truncated P4 data, expected ${expectedRasterBytes} bytes of raster data but only ${buf.length - rasterStart} bytes remain`
    );
  }

  for (let row = 0; row < height; row++) {
    const rowOffset = rasterStart + row * bytesPerRow;
    const rowBuf = buf.subarray(rowOffset, rowOffset + bytesPerRow);
    const rowBytes = packP4Row(rowBuf, width, dy);
    data.set(rowBytes, row * dy * 4);
  }

  return data;
}

/**
 * Parse a PBM (Portable Bitmap) buffer into potrace bitmap format.
 *
 * Supports P1 (ASCII) and P4 (binary) sub-formats.
 * The returned `data` is suitable for direct WASM memory copy:
 *   - Layout: dy = ceil(width/32) 32-bit words per row
 *   - Each word stored in little-endian byte order (native to WASM32)
 *   - Total size: dy * height * 4 bytes
 *
 * @throws {Error} On invalid magic number, unsupported format, truncated data,
 *                 zero/negative dimensions, or raster data mismatch.
 */
export function parsePbm(buffer: Uint8Array): PbmData {
  const buf = buffer;

  const { format, pos: afterMagic } = parseMagic(buf);

  let pos = afterMagic;
  const [width, posAfterWidth] = readPositiveInt(buf, pos);
  pos = posAfterWidth;
  const [height, posAfterHeight] = readPositiveInt(buf, pos);
  pos = posAfterHeight;

  if (width <= 0) {
    throw new Error(`PBM parse error: invalid width ${width}, must be positive`);
  }
  if (height <= 0) {
    throw new Error(`PBM parse error: invalid height ${height}, must be positive`);
  }
  if (width > MAX_DIM) {
    throw new Error(`PBM parse error: width ${width} exceeds maximum allowed dimension ${MAX_DIM}`);
  }
  if (height > MAX_DIM) {
    throw new Error(`PBM parse error: height ${height} exceeds maximum allowed dimension ${MAX_DIM}`);
  }

  const data = format === 1
    ? parseP1(buf, pos, width, height)
    : parseP4(buf, pos, width, height);

  return { width, height, data };
}