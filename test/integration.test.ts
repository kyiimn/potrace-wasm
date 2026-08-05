import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tracePbm, TurnPolicy } from "../dist/index.js";

function fromAscii(str: string): Uint8Array {
  return new Uint8Array(str.split("").map((c) => c.charCodeAt(0)));
}

function buildP4(header: string, raster: Uint8Array): Uint8Array {
  const headerBytes = fromAscii(header);
  const buf = new Uint8Array(headerBytes.length + raster.length);
  buf.set(headerBytes);
  buf.set(raster, headerBytes.length);
  return buf;
}

function p1AllBlack(width: number, height: number): Uint8Array {
  const pixels = Array(width * height).fill("1").join(" ");
  return fromAscii(`P1\n${width} ${height}\n${pixels}`);
}

function p1BlockOnWhite(imgW: number, imgH: number, bx: number, by: number, bw: number, bh: number): Uint8Array {
  const pixels: string[] = [];
  for (let r = 0; r < imgH; r++) {
    for (let c = 0; c < imgW; c++) {
      pixels.push((c >= bx && c < bx + bw && r >= by && r < by + bh) ? "1" : "0");
    }
  }
  return fromAscii(`P1\n${imgW} ${imgH}\n${pixels.join(" ")}`);
}

describe("tracePbm integration", () => {
  it("traces P1 1x1 black pixel to SVG", async () => {
    const input = fromAscii("P1\n1 1\n1");
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith("<?xml "), "SVG should start with <?xml declaration");
    assert.ok(svg.includes("<!DOCTYPE svg"), "SVG should have DOCTYPE");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG should have xmlns");
    assert.ok(svg.includes("<svg "), "SVG should contain <svg element");
    assert.ok(svg.includes('viewBox="0 0'), "SVG should have viewBox");
    assert.ok(svg.includes("</svg>"), "SVG should end with </svg>");
  });

  it("traces P4 1x1 black pixel to SVG", async () => {
    const input = buildP4("P4\n1 1\n", new Uint8Array([0x80]));
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith("<?xml "), "SVG should start with <?xml declaration");
    assert.ok(svg.includes("<!DOCTYPE svg"), "SVG should have DOCTYPE");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG should have xmlns");
    assert.ok(svg.includes("<svg "), "SVG should contain <svg element");
    assert.ok(svg.includes("</svg>"), "SVG should end with </svg>");
  });

  it("traces P4 32x32 solid black square to SVG with path data", async () => {
    const raster = new Uint8Array(32 * 4).fill(0xff);
    const input = buildP4("P4\n32 32\n", raster);
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith("<?xml "), "SVG should start with <?xml declaration");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG should have xmlns");
    assert.ok(svg.includes("<g transform="), "SVG should have <g transform> element");
    assert.ok(svg.includes("<path"), "SVG should contain a <path> element");

    const pathMatch = svg.match(/d="([^"]+)"/);
    assert.ok(pathMatch, "SVG should have a path with d attribute");
    assert.ok(pathMatch![1].includes("M"), "Path should have moveto command");
    assert.ok(pathMatch![1].includes("z") || pathMatch![1].includes("Z"), "Path should have close command");
  });

  it("turdsize option suppresses small speckles", async () => {
    const input = p1BlockOnWhite(32, 32, 15, 15, 2, 2);

    const svgNoSuppress = await tracePbm(input, { turdsize: 0 });
    const svgSuppress = await tracePbm(input, { turdsize: 10 });

    assert.ok(svgNoSuppress.includes("<path"), "turdsize=0 should trace small speckle");
    assert.ok(!svgSuppress.includes("<path"), "turdsize=10 should suppress small speckle");
  });

  it("turnpolicy option is accepted without error", async () => {
    const input = p1AllBlack(32, 32);
    for (const policy of [TurnPolicy.BLACK, TurnPolicy.WHITE, TurnPolicy.LEFT, TurnPolicy.RIGHT, TurnPolicy.MINORITY, TurnPolicy.MAJORITY]) {
      const svg = await tracePbm(input, { turnpolicy: policy });
      assert.ok(svg.startsWith("<?xml"), `turnpolicy=${policy} should produce SVG`);
    }
  });

  it("alphamax option is accepted and produces SVG", async () => {
    const input = p1AllBlack(32, 32);
    const svgSharp = await tracePbm(input, { alphamax: 0 });
    const svgSmooth = await tracePbm(input, { alphamax: 1.346 });

    assert.ok(svgSharp.startsWith("<?xml"), "alphamax=0 should produce SVG");
    assert.ok(svgSmooth.startsWith("<?xml"), "alphamax=1.346 should produce SVG");
  });

  it("opticurve and opttolerance options are accepted", async () => {
    const input = p1AllBlack(32, 32);

    const svgOn = await tracePbm(input, { opticurve: true, opttolerance: 0.2 });
    const svgOff = await tracePbm(input, { opticurve: false, opttolerance: 0.5 });

    assert.ok(svgOn.startsWith("<?xml"), "opticurve=true should produce SVG");
    assert.ok(svgOff.startsWith("<?xml"), "opticurve=false should produce SVG");
  });

  it("throws on empty buffer", async () => {
    await assert.rejects(
      () => tracePbm(new Uint8Array(0)),
      (err: unknown) => err instanceof Error,
    );
  });

  it("accepts PGM (P5) input since potrace supports grayscale", async () => {
    const input = fromAscii("P5\n1 1\n255\n0");
    const svg = await tracePbm(input);
    assert.ok(svg.startsWith("<?xml"), "P5 (PGM) should produce valid SVG");
  });

  it("reuses module singleton across multiple calls", async () => {
    const input = p1AllBlack(32, 32);
    const svg1 = await tracePbm(input);
    const svg2 = await tracePbm(input);

    assert.equal(svg1, svg2, "Two calls with same input should produce identical SVG");
  });

  it("handles 100 sequential calls without crash", async () => {
    const input = buildP4("P4\n32 32\n", new Uint8Array(32 * 4).fill(0xff));

    for (let i = 0; i < 100; i++) {
      const svg = await tracePbm(input);
      assert.ok(svg.startsWith("<?xml"), `Iteration ${i} should produce valid SVG`);
    }
  });

  it("produces CLI-compatible SVG structure with XML declaration, DOCTYPE, g transform, and metadata", async () => {
    const input = p1AllBlack(32, 32);
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith('<?xml version="1.0"'), "SVG should start with <?xml declaration");
    assert.ok(svg.includes("<!DOCTYPE svg"), "SVG should have DOCTYPE");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG must have xmlns");
    assert.ok(svg.includes("<g transform="), "SVG must have <g transform> for coordinate system");
    assert.ok(svg.includes("<path"), "SVG must contain <path>");
    assert.ok(svg.includes("</svg>"), "SVG must end with </svg>");
    assert.ok(svg.includes("<metadata>"), "SVG should have metadata element (CLI-compatible)");
    assert.ok(svg.includes("Created by potrace"), "SVG should have creator metadata");
    assert.ok(svg.includes('fill="#000000"'), "SVG g element should specify black fill");
    assert.ok(svg.includes('stroke="none"'), "SVG g element should specify no stroke");
  });

  it("produces valid SVG for image with foreground block", async () => {
    const input = p1BlockOnWhite(32, 32, 4, 4, 24, 24);
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith("<?xml "), "SVG should start with <?xml");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG must have xmlns");
    assert.ok(svg.includes("<g transform="), "SVG must have <g transform>");
    assert.ok(svg.includes("<path"), "SVG must contain <path> for foreground block");
    assert.ok(svg.includes("</svg>"), "SVG must end with </svg>");
  });

  it("produces empty <g> for all-white image (no <path>)", async () => {
    const pixels = Array(32 * 32).fill("0").join(" ");
    const input = fromAscii(`P1\n32 32\n${pixels}`);
    const svg = await tracePbm(input);

    assert.ok(svg.startsWith("<?xml "), "SVG should start with <?xml");
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), "SVG must have xmlns");
    assert.ok(svg.includes("<g transform="), "SVG must have <g transform>");
    assert.ok(!svg.includes("<path"), "All-white image should have no <path> elements");
    assert.ok(svg.includes("</svg>"), "SVG must end with </svg>");
  });

  it("uses scale transform with 0.1 factor matching CLI default unit=10", async () => {
    const input = p1AllBlack(32, 32);
    const svg = await tracePbm(input);

    assert.ok(svg.includes("scale(0.100000,-0.100000)"), "SVG should use scale(0.1,-0.1) for unit=10");
  });

  it("uses translate transform for Y-axis flip matching CLI default", async () => {
    const input = p1AllBlack(32, 32);
    const svg = await tracePbm(input);

    assert.ok(svg.includes("translate("), "SVG should have translate for Y-axis flip");
  });
});