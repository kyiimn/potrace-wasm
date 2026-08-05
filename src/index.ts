// @ts-expect-error -- Emscripten-generated module, no type declarations available at source level
import createModule from '../dist/potrace.mjs';
import type { PotraceOptions, PotraceModule } from './types.js';

// Module singleton — cache the promise to prevent concurrent double initialization
let modulePromise: Promise<PotraceModule> | null = null;

function getModule(): Promise<PotraceModule> {
  if (!modulePromise) {
    modulePromise = createModule() as Promise<PotraceModule>;
  }
  return modulePromise!;
}

const DEFAULT_OPTIONS: Required<PotraceOptions> = {
  turdsize: 2,
  turnpolicy: 4, // TurnPolicy.MINORITY
  alphamax: 1.0,
  opticurve: true,
  opttolerance: 0.2,
};

/**
 * Trace a PBM image buffer to SVG string using potrace's own backend.
 * Uses MEMFS for file I/O with potrace's bm_read() and page_svg().
 * @param pbmBuffer - Buffer or Uint8Array containing PBM (P1/P4) data
 * @param options - Tracing options (all optional, with sensible defaults)
 * @returns SVG string (CLI-compatible output with XML declaration, DOCTYPE, etc.)
 */
export async function tracePbm(
  pbmBuffer: Buffer | Uint8Array,
  options?: PotraceOptions,
): Promise<string> {
  const mod = await getModule();
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const inputPath = '/tmp/potrace_input.pbm';
  const outputPath = '/tmp/potrace_output.svg';

  // Write input to MEMFS
  mod.FS.writeFile(inputPath, new Uint8Array(pbmBuffer));

  try {
    // Allocate C strings for file paths
    const inputPtr = mod.stringToNewUTF8(inputPath);
    const outputPtr = mod.stringToNewUTF8(outputPath);

    let result: number;
    try {
      result = mod._potrace_glue_trace_file(
        inputPtr,
        outputPtr,
        opts.turdsize,
        opts.turnpolicy,
        opts.alphamax,
        opts.opticurve ? 1 : 0,
        opts.opttolerance,
      );
    } finally {
      mod._free(inputPtr);
      mod._free(outputPtr);
    }

    if (result !== 0) {
      throw new Error(`potrace trace failed with code ${result}`);
    }

    // Read output from MEMFS
    const svgBytes = mod.FS.readFile(outputPath);
    return new TextDecoder().decode(svgBytes);
  } finally {
    // Clean up MEMFS files
    try { mod.FS.unlink(inputPath); } catch {}
    try { mod.FS.unlink(outputPath); } catch {}
  }
}

// Re-export types
export { TurnPolicy } from './types.js';
export type { PotraceOptions, PotraceModule } from './types.js';