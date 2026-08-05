/** TurnPolicy enum matching potracelib.h constants */
export enum TurnPolicy {
  BLACK = 0,
  WHITE = 1,
  LEFT = 2,
  RIGHT = 3,
  MINORITY = 4,
  MAJORITY = 5,
  RANDOM = 7,
}

/** Options for tracePbm(), matching potrace_param_t defaults */
export interface PotraceOptions {
  /** Suppress speckles of up to this size (default: 2) */
  turdsize?: number;
  /** Turn policy for resolving ambiguities (default: MINORITY) */
  turnpolicy?: TurnPolicy;
  /** Corner threshold parameter (default: 1.0) */
  alphamax?: number;
  /** Whether to optimize curve corners (default: true) */
  opticurve?: boolean;
  /** Curve optimization tolerance (default: 0.2) */
  opttolerance?: number;
}

/** Emscripten MEMFS-like filesystem interface (subset used by potrace-wasm) */
export interface EmscriptenFS {
  writeFile(path: string, data: Uint8Array | ArrayBufferView): void;
  readFile(path: string): Uint8Array;
  unlink(path: string): void;
}

/** Emscripten module interface for potrace-wasm */
export interface PotraceModule {
  _potrace_glue_trace(w: number, h: number, dy: number, mapDataPtr: number): number;
  _potrace_glue_trace_ex(w: number, h: number, dy: number, mapDataPtr: number, paramPtr: number): number;
  _potrace_param_default(): number;
  _potrace_glue_get_result(statePtr: number): number;
  _potrace_glue_get_plist(statePtr: number): number;
  _potrace_glue_path_next(pathPtr: number): number;
  _potrace_glue_path_sign(pathPtr: number): number;
  _potrace_glue_curve_n(pathPtr: number): number;
  _potrace_glue_curve_tag(pathPtr: number, i: number): number;
  _potrace_glue_curve_point(pathPtr: number, i: number, j: number, outXPtr: number, outYPtr: number): void;
  _potrace_glue_free_state(statePtr: number): void;
  _potrace_glue_free_param(paramPtr: number): void;
  _potrace_glue_set_param(paramPtr: number, turdsize: number, turnpolicy: number, alphamax: number, opticurve: number, opttolerance: number): void;
  _potrace_glue_trace_file(inputPathPtr: number, outputPathPtr: number, turdsize: number, turnpolicy: number, alphamax: number, opticurve: number, opttolerance: number): number;
  _potrace_version(): number;
  _malloc(size: number): number;
  _free(ptr: number): void;
  getValue(ptr: number, type: 'double' | 'i32' | 'i8' | 'i16' | 'i64' | 'float' | '*'): number;
  setValue(ptr: number, value: number, type: 'double' | 'i32' | 'i8' | 'i16' | 'i64' | 'float' | '*'): void;
  HEAPU8: Uint8Array;
  HEAPU32: Uint32Array;
  HEAPF64: Float64Array;
  FS: EmscriptenFS;
  stringToNewUTF8(str: string): number;
}

export type PotraceModuleFactory = () => Promise<PotraceModule>;