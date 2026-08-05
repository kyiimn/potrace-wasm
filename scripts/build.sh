#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

VENDOR_SRC="$PROJECT_DIR/vendor/potrace-1.16/src"
SRC_DIR="$PROJECT_DIR/src"
DIST_DIR="$PROJECT_DIR/dist"

# Check emcc availability
if ! command -v emcc &> /dev/null; then
  echo "Error: emcc (Emscripten) not found. Install from https://emscripten.org/"
  exit 1
fi

# Create dist directory
mkdir -p "$DIST_DIR"

# Compile
emcc \
  -O3 \
  -DHAVE_CONFIG_H \
  -DPOTRACE='"potrace"' \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s EXPORT_NAME=createPotraceModule \
  -s ENVIRONMENT=node \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s FILESYSTEM=1 \
  -s MALLOC=emmalloc \
  -s EXIT_RUNTIME=0 \
  -s STRICT=1 \
  -s SINGLE_FILE=1 \
  -s EXPORTED_FUNCTIONS='["_potrace_trace","_potrace_param_default","_potrace_param_free","_potrace_state_free","_potrace_version","_potrace_glue_trace","_potrace_glue_trace_ex","_potrace_glue_get_result","_potrace_glue_get_plist","_potrace_glue_path_next","_potrace_glue_path_sign","_potrace_glue_curve_n","_potrace_glue_curve_tag","_potrace_glue_curve_point","_potrace_glue_free_state","_potrace_glue_free_param","_potrace_glue_set_param","_potrace_glue_trace_file","_malloc","_free"]' \
  -s EXPORTED_RUNTIME_METHODS='["ccall","cwrap","getValue","setValue","UTF8ToString","UTF8ArrayToString","stringToNewUTF8","HEAPU8","HEAPU32","HEAPF64","FS"]' \
  -I"$VENDOR_SRC" \
  -I"$SRC_DIR" \
  "$VENDOR_SRC/curve.c" \
  "$VENDOR_SRC/trace.c" \
  "$VENDOR_SRC/decompose.c" \
  "$VENDOR_SRC/potracelib.c" \
  "$VENDOR_SRC/backend_svg.c" \
  "$VENDOR_SRC/bitmap_io.c" \
  "$VENDOR_SRC/trans.c" \
  "$VENDOR_SRC/bbox.c" \
  "$SRC_DIR/potrace_glue.c" \
  -o "$DIST_DIR/potrace.mjs"

echo "Build complete: $DIST_DIR/potrace.mjs"