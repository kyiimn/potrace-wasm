import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePbm } from "../src/pbm-parser.ts";

/** Helper: create a Uint8Array from a string (ASCII-safe) */
function fromAscii(str: string): Uint8Array {
  return new Uint8Array(str.split("").map((c) => c.charCodeAt(0)));
}

/** Helper: get a specific bit from potrace-format data.
 *  potrace format: dy = ceil(width/32) words per row, MSB first, little-endian bytes (native WASM32). */
function getBit(data: Uint8Array, width: number, row: number, col: number): boolean {
  const dy = Math.ceil(width / 32);
  const wordIdx = col >> 5;
  const bitIdx = 31 - (col & 31);
  const wordOffset = row * dy * 4 + wordIdx * 4;
  const view = new DataView(data.buffer, data.byteOffset + wordOffset, 4);
  const word = view.getUint32(0, true);
  return (word & (1 << bitIdx)) !== 0;
}

describe("parsePbm", () => {
  it("parses P1 1x1 black pixel", () => {
    // P1 format: ASCII, 1=black
    const input = fromAscii("P1\n1 1\n1");
    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    // 1 pixel black → bit 0 of word 0 should be set (MSB = bit 31 of word, col 0 = bit 31)
    assert.equal(getBit(result.data, 1, 0, 0), true);
  });

  it("parses P1 1x1 white pixel (0)", () => {
    const input = fromAscii("P1\n1 1\n0");
    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    assert.equal(getBit(result.data, 1, 0, 0), false);
  });

  it("parses P4 1x1 black pixel", () => {
    // P4 binary: width=1, height=1, single byte with MSB set (bit 0 = leftmost pixel)
    const header = fromAscii("P4\n1 1\n");
    const raster = new Uint8Array([0x80]); // bit 7 set = col 0 is black
    const input = new Uint8Array(header.length + raster.length);
    input.set(header);
    input.set(raster, header.length);

    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    assert.equal(getBit(result.data, 1, 0, 0), true);
  });

  it("parses P4 8x8 solid black square", () => {
    // P4 binary: 8 pixels wide → 1 byte per row, all bits set = 0xFF
    // 8 rows, each row = 0xFF
    const header = fromAscii("P4\n8 8\n");
    const raster = new Uint8Array(8).fill(0xff);
    const input = new Uint8Array(header.length + raster.length);
    input.set(header);
    input.set(raster, header.length);

    const result = parsePbm(input);
    assert.equal(result.width, 8);
    assert.equal(result.height, 8);

    // All 64 pixels should be black (bit set)
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        assert.equal(getBit(result.data, 8, row, col), true, `row=${row} col=${col}`);
      }
    }
  });

  it("parses P4 with width > 8 (multi-byte rows)", () => {
    // 10 pixels wide → 2 bytes per row, row 0: 0xFF 0xC0 (10 bits: all 1s)
    // Row padding: 10 pixels in 2 bytes, last 6 bits unused
    const header = fromAscii("P4\n10 1\n");
    const raster = new Uint8Array([0xff, 0xc0]); // 11111111 11000000
    const input = new Uint8Array(header.length + raster.length);
    input.set(header);
    input.set(raster, header.length);

    const result = parsePbm(input);
    assert.equal(result.width, 10);
    assert.equal(result.height, 1);

    // First 10 pixels should be black
    for (let col = 0; col < 10; col++) {
      assert.equal(getBit(result.data, 10, 0, col), true, `col=${col}`);
    }
  });

  it("handles comments in P1 header", () => {
    const input = fromAscii("P1\n# This is a comment\n1 1\n# pixel value\n1");
    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    assert.equal(getBit(result.data, 1, 0, 0), true);
  });

  it("handles comments in P4 header", () => {
    const header = fromAscii("P4\n# dimensions\n1 1\n");
    const raster = new Uint8Array([0x80]);
    const input = new Uint8Array(header.length + raster.length);
    input.set(header);
    input.set(raster, header.length);

    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    assert.equal(getBit(result.data, 1, 0, 0), true);
  });

  it("throws on invalid magic number", () => {
    const input = fromAscii("P2\n1 1\n0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("not supported")
    );
  });

  it("throws on completely invalid magic", () => {
    const input = fromAscii("XX\n1 1\n0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("invalid magic")
    );
  });

  it("throws on truncated P1 data", () => {
    // Header says 2x2 but only provides 2 pixels
    const input = fromAscii("P1\n2 2\n1 0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("truncated")
    );
  });

  it("throws on truncated P4 data", () => {
    const header = fromAscii("P4\n8 8\n");
    // Header says 8x8 = 8 bytes of raster, but we only provide 2
    const raster = new Uint8Array([0xff, 0xff]);
    const input = new Uint8Array(header.length + raster.length);
    input.set(header);
    input.set(raster, header.length);

    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("truncated")
    );
  });

  it("throws on zero width", () => {
    const input = fromAscii("P1\n0 1\n0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("invalid width")
    );
  });

  it("throws on zero height", () => {
    const input = fromAscii("P1\n1 0\n0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("invalid height")
    );
  });

  it("throws on invalid P1 pixel value", () => {
    const input = fromAscii("P1\n1 1\n2");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("invalid P1 pixel")
    );
  });

  it("correctly converts P1 data to potrace format with multi-word rows", () => {
    // 40 pixels wide → dy = ceil(40/32) = 2 words per row
    // Single row: bits 0-31 in word 0, bits 32-39 in word 1
    // All pixels black (1)
    const pixels = "1".repeat(40);
    const input = fromAscii(`P1\n40 1\n${pixels}`);
    const result = parsePbm(input);
    assert.equal(result.width, 40);
    assert.equal(result.height, 1);

    // All 40 bits should be set
    for (let col = 0; col < 40; col++) {
      assert.equal(getBit(result.data, 40, 0, col), true, `col=${col}`);
    }
  });

  it("handles Buffer input (not just Uint8Array)", () => {
    // Buffer extends Uint8Array, so this should work
    const input = Buffer.from("P1\n1 1\n1", "ascii");
    const result = parsePbm(input);
    assert.equal(result.width, 1);
    assert.equal(result.height, 1);
    assert.equal(getBit(result.data, 1, 0, 0), true);
  });

  it("throws on P5 (PGM binary) format", () => {
    const input = fromAscii("P5\n1 1\n255\n0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("not supported")
    );
  });

  it("throws on P3 (PPM ASCII) format", () => {
    const input = fromAscii("P3\n1 1\n255\n0 0 0");
    assert.throws(
      () => parsePbm(input),
      (err: unknown) => err instanceof Error && err.message.includes("not supported")
    );
  });
});