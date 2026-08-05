#include <stdlib.h>
#include <stdio.h>
#include "potracelib.h"
#include "curve.h"
#include "main.h"
#include "backend_svg.h"
#include "bitmap_io.h"
#include "bitmap.h"
#include "trans.h"
#include <emscripten.h>
#include <stdint.h>

/* Global info struct required by backend_svg.c (references info.unit, info.color, etc.) */
info_t info;

EMSCRIPTEN_KEEPALIVE
void *potrace_glue_trace(int w, int h, int dy, uint8_t *map_data) {
  potrace_bitmap_t bm;
  bm.w = w;
  bm.h = h;
  bm.dy = dy;
  bm.map = (potrace_word *)map_data;

  potrace_param_t *param = potrace_param_default();
  if (!param) {
    return NULL;
  }
  potrace_state_t *state = potrace_trace(param, &bm);
  potrace_param_free(param);
  return (void *)state;
}

EMSCRIPTEN_KEEPALIVE
void *potrace_glue_trace_ex(int w, int h, int dy, uint8_t *map_data, void *param_ptr) {
  potrace_bitmap_t bm;
  bm.w = w;
  bm.h = h;
  bm.dy = dy;
  bm.map = (potrace_word *)map_data;

  potrace_state_t *state = potrace_trace((potrace_param_t *)param_ptr, &bm);
  return (void *)state;
}

EMSCRIPTEN_KEEPALIVE
int potrace_glue_get_result(void *state_ptr) {
  return ((potrace_state_t *)state_ptr)->status;
}

EMSCRIPTEN_KEEPALIVE
void *potrace_glue_get_plist(void *state_ptr) {
  return (void *)((potrace_state_t *)state_ptr)->plist;
}

EMSCRIPTEN_KEEPALIVE
void *potrace_glue_path_next(void *path_ptr) {
  return (void *)((potrace_path_t *)path_ptr)->next;
}

EMSCRIPTEN_KEEPALIVE
int potrace_glue_path_sign(void *path_ptr) {
  return ((potrace_path_t *)path_ptr)->sign;
}

EMSCRIPTEN_KEEPALIVE
int potrace_glue_curve_n(void *path_ptr) {
  return ((potrace_path_t *)path_ptr)->curve.n;
}

EMSCRIPTEN_KEEPALIVE
int potrace_glue_curve_tag(void *path_ptr, int i) {
  return ((potrace_path_t *)path_ptr)->curve.tag[i];
}

EMSCRIPTEN_KEEPALIVE
void potrace_glue_curve_point(void *path_ptr, int i, int j, double *out_x, double *out_y) {
  potrace_dpoint_t pt = ((potrace_path_t *)path_ptr)->curve.c[i][j];
  *out_x = pt.x;
  *out_y = pt.y;
}

EMSCRIPTEN_KEEPALIVE
void potrace_glue_free_state(void *state_ptr) {
  potrace_state_free((potrace_state_t *)state_ptr);
}

EMSCRIPTEN_KEEPALIVE
void potrace_glue_free_param(void *param_ptr) {
  potrace_param_free((potrace_param_t *)param_ptr);
}

EMSCRIPTEN_KEEPALIVE
void potrace_glue_set_param(void *param_ptr, int turdsize, int turnpolicy, double alphamax, int opticurve, double opttolerance) {
  potrace_param_t *p = (potrace_param_t *)param_ptr;
  p->turdsize = turdsize;
  p->turnpolicy = turnpolicy;
  p->alphamax = alphamax;
  p->opticurve = opticurve;
  p->opttolerance = opttolerance;
}

/*
 * Full pipeline: read PBM from MEMFS file, trace, write SVG to MEMFS file.
 * Uses potrace's own bm_read() and page_svg() for CLI-compatible output.
 *
 * Returns: 0 on success, negative on error:
 *   -1: failed to open/read input file
 *   -2: failed to allocate params
 *   -3: potrace_trace failed
 *   -4: failed to open output file
 */
EMSCRIPTEN_KEEPALIVE
int potrace_glue_trace_file(const char *input_path, const char *output_path,
                            int turdsize, int turnpolicy, double alphamax,
                            int opticurve, double opttolerance) {
  /* Read bitmap using potrace's own bm_read */
  FILE *fin = fopen(input_path, "rb");
  if (!fin) {
    return -1;
  }

  potrace_bitmap_t *bm = NULL;
  /* Use default blacklevel 0.5 (matching CLI potrace default) */
  int rc = bm_read(fin, 0.5, &bm);
  fclose(fin);

  if (rc < 0 || !bm) {
    if (bm) bm_free(bm);
    return -1;
  }

  /* Set up tracing parameters */
  potrace_param_t *param = potrace_param_default();
  if (!param) {
    bm_free(bm);
    return -2;
  }
  param->turdsize = turdsize;
  param->turnpolicy = turnpolicy;
  param->alphamax = alphamax;
  param->opticurve = opticurve;
  param->opttolerance = opttolerance;

  /* Trace */
  potrace_state_t *st = potrace_trace(param, bm);
  potrace_param_free(param);

  if (!st || st->status != POTRACE_STATUS_OK) {
    if (st) potrace_state_free(st);
    bm_free(bm);
    return -3;
  }

  /* Set up info struct (global, used by backend_svg.c for unit, color, fillcolor, etc.) */
  info.unit = 10.0;        /* matches CLI default: coordinates are scaled by 1/unit */
  info.color = 0x000000;   /* black foreground */
  info.fillcolor = 0xffffff; /* white fill for opaque mode (not used when opaque=0) */
  info.opaque = 0;         /* transparent background (matches CLI default with -s) */
  info.grouping = 1;       /* connected components (matches CLI default) */
  info.debug = 0;
  info.angle = 0;

  /* Set up coordinate transformation (matching CLI potrace defaults) */
  trans_t trans;
  trans_from_rect(&trans, (double)bm->w, (double)bm->h);

  /* Set up imginfo for SVG output */
  imginfo_t imginfo;
  imginfo.pixwidth = bm->w;
  imginfo.pixheight = bm->h;
  imginfo.width = (double)bm->w;
  imginfo.height = (double)bm->h;
  imginfo.lmar = 0;
  imginfo.rmar = 0;
  imginfo.tmar = 0;
  imginfo.bmar = 0;
  imginfo.trans = trans;

  /* page_svg emits <path d=""/> for NULL plist; CLI omits <path> entirely. */
  FILE *fout = fopen(output_path, "w");
  if (!fout) {
    potrace_state_free(st);
    bm_free(bm);
    return -4;
  }

  if (st->plist) {
    page_svg(fout, st->plist, &imginfo);
  } else {
    double bboxx = imginfo.trans.bb[0] + imginfo.lmar + imginfo.rmar;
    double bboxy = imginfo.trans.bb[1] + imginfo.tmar + imginfo.bmar;
    double origx = imginfo.trans.orig[0] + imginfo.lmar;
    double origy = bboxy - imginfo.trans.orig[1] - imginfo.bmar;
    double scalex = imginfo.trans.scalex / info.unit;
    double scaley = -imginfo.trans.scaley / info.unit;

    fprintf(fout, "<?xml version=\"1.0\" standalone=\"no\"?>\n");
    fprintf(fout, "<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 20010904//EN\"\n");
    fprintf(fout, " \"http://www.w3.org/TR/2001/REC-SVG-20010904/DTD/svg10.dtd\">\n");
    fprintf(fout, "<svg version=\"1.0\" xmlns=\"http://www.w3.org/2000/svg\"\n");
    fprintf(fout, " width=\"%.6fpt\" height=\"%.6fpt\" viewBox=\"0 0 %.6f %.6f\"\n", bboxx, bboxy, bboxx, bboxy);
    fprintf(fout, " preserveAspectRatio=\"xMidYMid meet\">\n");
    fprintf(fout, "<metadata>\n");
    fprintf(fout, "Created by " POTRACE " " VERSION ", written by Peter Selinger 2001-2019\n");
    fprintf(fout, "</metadata>\n");
    fprintf(fout, "<g transform=\"");
    if (origx != 0 || origy != 0) {
      fprintf(fout, "translate(%.6f,%.6f) ", origx, origy);
    }
    if (info.angle != 0) {
      fprintf(fout, "rotate(%.2f) ", -info.angle);
    }
    fprintf(fout, "scale(%.6f,%.6f)", scalex, scaley);
    fprintf(fout, "\"\n");
    fprintf(fout, "fill=\"#%06x\" stroke=\"none\">\n", info.color);
    fprintf(fout, "</g>\n");
    fprintf(fout, "</svg>\n");
    fflush(fout);
  }
  fclose(fout);

  potrace_state_free(st);
  bm_free(bm);
  return 0;
}