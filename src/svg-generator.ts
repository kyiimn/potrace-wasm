import type { PotraceModule } from "./types.js";

const POTRACE_STATUS_OK = 0;
const POTRACE_CORNER = 1;
const POTRACE_CURVETO = 2;

function getPoint(
  mod: PotraceModule,
  pathPtr: number,
  i: number,
  j: number,
): { x: number; y: number } {
  const bufPtr = mod._malloc(16);
  if (bufPtr === 0) {
    throw new Error("potrace-wasm: failed to allocate memory for curve point");
  }
  try {
    const xPtr = bufPtr;
    const yPtr = bufPtr + 8;
    mod._potrace_glue_curve_point(pathPtr, i, j, xPtr, yPtr);
    return {
      x: mod.getValue(xPtr, "double"),
      y: mod.getValue(yPtr, "double"),
    };
  } finally {
    mod._free(bufPtr);
  }
}

function buildPathData(mod: PotraceModule, pathPtr: number): string {
  const n = mod._potrace_glue_curve_n(pathPtr);
  if (n === 0) return "";

  const start = getPoint(mod, pathPtr, 0, 0);
  const parts: string[] = [`M${start.x},${start.y}`];

  for (let i = 0; i < n; i++) {
    const tag = mod._potrace_glue_curve_tag(pathPtr, i);

    if (tag === POTRACE_CORNER) {
      const p1 = getPoint(mod, pathPtr, i, 1);
      const p2 = getPoint(mod, pathPtr, i, 2);
      parts.push(`L${p1.x},${p1.y}`, `L${p2.x},${p2.y}`);
    } else if (tag === POTRACE_CURVETO) {
      const cp1 = getPoint(mod, pathPtr, i, 0);
      const cp2 = getPoint(mod, pathPtr, i, 1);
      const ep = getPoint(mod, pathPtr, i, 2);
      parts.push(
        `C${cp1.x},${cp1.y} ${cp2.x},${cp2.y} ${ep.x},${ep.y}`,
      );
    }
  }

  parts.push("Z");
  return parts.join(" ");
}

export function generateSvg(
  mod: PotraceModule,
  statePtr: number,
  width: number,
  height: number,
): string {
  const status = mod._potrace_glue_get_result(statePtr);
  if (status !== POTRACE_STATUS_OK) {
    throw new Error(`potrace-wasm: tracing failed with status ${status}`);
  }

  const pathElements: string[] = [];
  let pathPtr = mod._potrace_glue_get_plist(statePtr);

  while (pathPtr !== 0) {
    const pathData = buildPathData(mod, pathPtr);
    if (pathData.length > 0) {
      pathElements.push(`<path d="${pathData}"/>`);
    }
    pathPtr = mod._potrace_glue_path_next(pathPtr);
  }

  const inner = pathElements.join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><g fill="black" fill-rule="evenodd" transform="translate(0,${height}) scale(1,-1)">${inner}</g></svg>`;
}