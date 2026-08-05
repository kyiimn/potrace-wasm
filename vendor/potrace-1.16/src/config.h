#ifndef CONFIG_H
#define CONFIG_H

/* potrace version */
#define VERSION "1.16"
#define PACKAGE_VERSION "1.16"

/* Package identification */
#define PACKAGE_NAME "potrace"
#define PACKAGE "potrace"
#define PACKAGE_STRING "potrace 1.16"
#define PACKAGE_TARNAME "potrace"
#define PACKAGE_BUGREPORT "selinger@users.sourceforge.net"
#define PACKAGE_URL "http://potrace.sourceforge.net/"

/* Potrace binary name (used in SVG metadata) */
#define POTRACE "potrace"

/* Standard headers available in Emscripten */
#define HAVE_INTTYPES_H 1
#define HAVE_STDLIB_H 1
#define HAVE_STRING_H 1
#define HAVE_STDINT_H 1
#define HAVE_MEMORY_H 1
#define HAVE_STRINGS_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_UNISTD_H 1
#define HAVE_STRCASECMP 1
#define STDC_HEADERS 1

/* No i386 optimizations on WASM */
/* #undef HAVE_I386 */

/* No inline assembly on WASM */
#ifndef inline
#define inline __inline__
#endif

/* M_PI may not be defined in strict C99 mode */
#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#endif /* CONFIG_H */