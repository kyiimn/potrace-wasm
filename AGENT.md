# potrace-wasm

Node.js WASM package for potrace 1.16 — converts PBM bitmap images to SVG.

## Overview

potrace-wasm compiles the potrace bitmap tracing library (v1.16) to WebAssembly via Emscripten, exposing a high-level TypeScript API: `tracePbm(pbmBuffer, options?) → svgString`.

Only PBM (P1 ASCII, P4 binary) input is supported. Output is SVG only.

## User Decisions

1. **Output format: SVG only.** JS traverses the potrace path tree and generates SVG markup. No FILE* backend is used.
2. **Source management: vendor/ direct inclusion.** potrace 1.16 source lives in `vendor/potrace-1.16/` and is checked into the repo.
3. **Input API: Buffer-based.** `tracePbm(pbmBuffer, options?)` accepts a Node.js Buffer containing raw PBM data. FILESYSTEM=0 eliminates file I/O from the WASM build.
4. **C glue functions** (`potrace_glue_*`) provide struct access, avoiding direct JS offset calculations against potrace C structs.
5. **ESM/CJS dual export.** ESM via `potrace.mjs` (SINGLE_FILE=1, MODULARIZE=1, EXPORT_ES6=1); CJS via `index.cjs` wrapper.
6. **License: GPL-2.0-or-later** (potrace derivative).
7. **No LTO patch** (i386-only, irrelevant for WASM).
8. **Node target: >=18** (LTS).
9. **PBM parser: JS implementation** supporting P1 and P4 only.
10. **Testing: node:test**.
11. **CI: GitHub Actions** with emsdk Docker, Node 18/20/22 matrix.
12. **emsdk version pinning** for CI reproducibility.

## Architecture

```
vendor/potrace-1.16/src/    ← upstream C source (curve.c, trace.c, decompose.c, potracelib.c)
src/potrace_glue.c          ← C glue: potrace_glue_* functions (EMSCRIPTEN_KEEPALIVE)
src/pbm-parser.ts            ← JS PBM parser (P1/P4 → potrace bitmap buffer)
src/svg-generator.ts         ← JS SVG generator (path tree → SVG string)
src/index.ts                 ← TypeScript high-level API: tracePbm()
dist/potrace.mjs             ← Emscripten output (SINGLE_FILE, MODULARIZE, EXPORT_ES6, ENVIRONMENT=node)
dist/index.d.ts              ← TypeScript declarations
dist/index.cjs               ← CJS wrapper
```

### Build Pipeline

`emcc` compiles `vendor/potrace-1.16/src/{curve,trace,decompose,potracelib}.c` + `src/potrace_glue.c` with `config.h` → `dist/potrace.mjs`.

Emscripten flags:
- `-O3`
- `-s MODULARIZE=1 -s EXPORT_ES6=1 -s EXPORT_NAME=createPotraceModule`
- `-s ENVIRONMENT=node`
- `-s ALLOW_MEMORY_GROWTH=1`
- `-s FILESYSTEM=0 -s MALLOC=emmalloc`
- `-s EXIT_RUNTIME=0 -s STRICT=1`
- `-s SINGLE_FILE=1`

### potrace Public API (5 functions)

- `potrace_trace` — trace a bitmap
- `potrace_param_default` — create default parameters
- `potrace_param_free` — free parameters
- `potrace_state_free` — free trace state
- `potrace_version` — library version string

### C Glue Functions

- `potrace_glue_trace` — run trace with parameters
- `potrace_glue_get_result` — get trace result state
- `potrace_glue_get_plist` — get path list head
- `potrace_glue_path_next` — next path in list
- `potrace_glue_path_sign` — path sign (0=outline, 1=hole)
- `potrace_glue_curve_n` — number of curve segments
- `potrace_glue_curve_tag` — curve segment tag (CORNER=1, CURVETO=2)
- `potrace_glue_curve_point` — get curve point (x, y)
- `potrace_glue_free_state` — free trace state
- `potrace_glue_free_param` — free parameters
- `potrace_glue_set_param` — set a parameter value

### TurnPolicy Enum

| Value | Name      |
|-------|-----------|
| 0     | BLACK     |
| 1     | WHITE     |
| 2     | LEFT      |
| 3     | RIGHT     |
| 4     | MINORITY  |
| 5     | MAJORITY  |
| 7     | RANDOM    |

### PotraceOptions Defaults

| Parameter    | Default |
|-------------|---------|
| turdsize    | 2       |
| turnpolicy  | MINORITY (4) |
| alphamax    | 1.0     |
| opticurve   | true    |
| opttolerance| 0.2     |

## Key Constraints

- **No FILE* backends** — FILESYSTEM=0 eliminates all file I/O from WASM
- **No browser APIs** — ENVIRONMENT=node, no web-specific code
- **No file path input** — all input via Buffer
- **SVG output only** — no PostScript, EPS, or other backends

## Build

```bash
npm run build        # build:wasm + build:ts
npm run build:wasm   # bash scripts/build.sh
npm run build:ts     # tsc
npm test             # node --test test/**/*.test.ts
```

## License

GPL-2.0-or-later — potrace is GPL-licensed, and this WASM build is a derivative work.