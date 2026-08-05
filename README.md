# potrace-wasm

Node.js WASM package for potrace 1.16. Converts PBM bitmap images to SVG strings.

## Installation

```bash
npm install potrace-wasm
```

## Quick start

```js
import { tracePbm } from 'potrace-wasm';
import fs from 'node:fs';

// Read a PBM file and convert to SVG
const pbmBuffer = fs.readFileSync('image.pbm');
const svg = await tracePbm(pbmBuffer);
console.log(svg);
```

## API

### `tracePbm(pbmBuffer, options?)`

Trace a PBM image and return an SVG string.

```ts
import { tracePbm, TurnPolicy } from 'potrace-wasm';

const svg = await tracePbm(pbmBuffer, {
  turdsize: 2,
  turnpolicy: TurnPolicy.MINORITY,
  alphamax: 1.0,
  opticurve: true,
  opttolerance: 0.2,
});
```

- `pbmBuffer` — `Buffer | Uint8Array` containing raw PBM data
- `options` — optional tracing options (see `PotraceOptions`)
- Returns `Promise<string>` resolving to an SVG fragment

### `PotraceOptions`

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `turdsize` | `number` | `2` | Suppress speckles of up to this pixel count |
| `turnpolicy` | `TurnPolicy` | `TurnPolicy.MINORITY` | Turn policy for resolving pixel ambiguities |
| `alphamax` | `number` | `1.0` | Corner threshold parameter (0.0 = sharp corners, 1.0 = smoother) |
| `opticurve` | `boolean` | `true` | Whether to optimize curve corners |
| `opttolerance` | `number` | `0.2` | Curve optimization tolerance |

### `TurnPolicy`

```ts
export enum TurnPolicy {
  BLACK = 0,
  WHITE = 1,
  LEFT = 2,
  RIGHT = 3,
  MINORITY = 4,
  MAJORITY = 5,
  RANDOM = 7,
}
```

## Supported input formats

This package only supports PBM (Portable Bitmap) files in the following sub-formats:

- `P1` — ASCII encoded
- `P4` — binary encoded

PGM, PPM, and other Netpbm formats are not supported. Input must be a single bitmap image; color or grayscale data will be rejected.

## Build from source

Building the WASM bundle requires [Emscripten](https://emscripten.org/) (`emcc`) installed and available on your path.

```bash
# Compile both WASM and TypeScript
npm run build

# Compile only the WASM bundle
npm run build:wasm

# Compile only TypeScript
npm run build:ts

# Run tests
npm test
```

## License

This package is licensed under the GNU General Public License version 2 or later (GPL-2.0-or-later). It is a derivative work of [potrace](http://potrace.sourceforge.net) by Peter Selinger, and the GPL applies to the entire package. See the `LICENSE` file for the full license text.
