// Renderizador offline da taverna (Truco da Taverna).
// Mesma câmera e mesmas medidas do jogo (public/js/scene/camera.js): olho na origem,
// X à direita, Y para cima, Z para a frente, inclinação de 14°.
// Gera uma imagem HDR (float32 RGB) que o post.py transforma no painel .webp do cenário.
//
// Compilar: gcc -O3 -march=native -ffast-math -fopenmp render_room.c -o render_room -lm
// Uso: render_room <pasta_texturas> <saida.raw> <f> <amostras_por_lado> <x0> <x1> <y0> <y1>
//   f  = pixels por unidade do plano da imagem (distância focal)
//   x0..x1, y0..y1 = janela do plano da imagem (tangentes; y cresce para baixo)
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <omp.h>

#define PI 3.14159265f
typedef struct { float x, y, z; } V;
static inline V vv(float x, float y, float z) { V r = { x, y, z }; return r; }
static inline V add(V a, V b) { return vv(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return vv(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V scl(V a, float s) { return vv(a.x * s, a.y * s, a.z * s); }
static inline V mulv(V a, V b) { return vv(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V nrm(V a) { float l = sqrtf(dot(a, a)); return l > 0 ? scl(a, 1.0f / l) : a; }
static inline V cross(V a, V b) { return vv(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline V mixv(V a, V b, float t) { return add(a, scl(sub(b, a), t)); }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline float fractf(float x) { return x - floorf(x); }
static inline float smooth(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float minf(float a, float b) { return a < b ? a : b; }
static inline float maxf(float a, float b) { return a > b ? a : b; }
static inline float axisv(V a, int i) { return i == 0 ? a.x : i == 1 ? a.y : a.z; }
static inline V lin(V c) { return vv(c.x * c.x, c.y * c.y, c.z * c.z); } // sRGB aproximado → linear (γ=2)

// ------------------------------------------------------------------ ruído
static inline uint32_t ih(uint32_t x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
static inline float h2(int a, int b) { return ih((uint32_t)a * 0x9E3779B1U ^ ih((uint32_t)b + 0x7F4A7C15U)) * (1.0f / 4294967296.0f); }
static inline float h3(int a, int b, int c) { return ih((uint32_t)a * 0x9E3779B1U ^ ih((uint32_t)b * 0x85EBCA77U ^ ih((uint32_t)c + 0xC2B2AE3DU))) * (1.0f / 4294967296.0f); }
static float vn3(float x, float y, float z) {
  int xi = (int)floorf(x), yi = (int)floorf(y), zi = (int)floorf(z);
  float fx = x - xi, fy = y - yi, fz = z - zi;
  float u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  float a = mixf(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), b = mixf(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u);
  float c = mixf(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), d = mixf(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u);
  return mixf(mixf(a, b, v), mixf(c, d, v), w);
}
static float fbm(float x, float y, float z, int oct) {
  float s = 0, a = 0.5f, n = 0;
  for (int i = 0; i < oct; i++) { s += a * vn3(x, y, z); n += a; x = x * 2.03f + 1.7f; y = y * 2.01f + 9.2f; z = z * 1.97f + 3.1f; a *= 0.5f; }
  return s / n;
}

// ------------------------------------------------------------------ texturas pintadas
typedef struct { int w, h; uint8_t *p; } Tex;
enum { T_SIGN, T_SHIELD, T_BGREEN, T_BRED, T_BBLUE, T_WMOON, T_WIN, T_N };
static Tex TX[T_N];
static void load_tex(int id, const char *dir, const char *name) {
  char path[1024]; snprintf(path, sizeof path, "%s/%s.tex", dir, name);
  FILE *f = fopen(path, "rb"); if (!f) { fprintf(stderr, "sem textura %s\n", path); exit(1); }
  int wh[2]; if (fread(wh, 4, 2, f) != 2) exit(1);
  TX[id].w = wh[0]; TX[id].h = wh[1];
  TX[id].p = malloc((size_t)wh[0] * wh[1] * 4);
  if (fread(TX[id].p, 4, (size_t)wh[0] * wh[1], f) != (size_t)wh[0] * wh[1]) exit(1);
  fclose(f);
}
// u,v em [0,1] (v=0 em cima). Devolve RGBA 0..1 (cor ainda em sRGB).
static void tex(int id, float u, float v, float o[4]) {
  Tex *t = &TX[id];
  float x = clampf(u, 0, 1) * (t->w - 1), y = clampf(v, 0, 1) * (t->h - 1);
  int x0 = (int)x, y0 = (int)y; int x1 = x0 + 1 < t->w ? x0 + 1 : x0, y1 = y0 + 1 < t->h ? y0 + 1 : y0;
  float fx = x - x0, fy = y - y0;
  const uint8_t *a = t->p + ((size_t)y0 * t->w + x0) * 4, *b = t->p + ((size_t)y0 * t->w + x1) * 4;
  const uint8_t *c = t->p + ((size_t)y1 * t->w + x0) * 4, *d = t->p + ((size_t)y1 * t->w + x1) * 4;
  for (int i = 0; i < 4; i++) o[i] = (mixf(mixf(a[i], b[i], fx), mixf(c[i], d[i], fx), fy)) / 255.0f;
}
static float tex_alpha_nearest(int id, float u, float v) {
  Tex *t = &TX[id];
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  int x = (int)(u * (t->w - 1) + 0.5f), y = (int)(v * (t->h - 1) + 0.5f);
  return t->p[((size_t)y * t->w + x) * 4 + 3] / 255.0f;
}

// ------------------------------------------------------------------ mundo
#define FLOOR_Y -1.25f
#define CEIL_Y 1.55f
#define BACK_Z 5.0f
#define SIDE_X 3.2f
#define FRONT_Z -0.8f
#define GLASS_Z 5.14f

typedef struct { float x0, x1, y0, y1; int tex; } Win;
static const Win WINS[2] = { { 0.2f, 0.95f, -0.2f, 0.85f, T_WMOON }, { 1.45f, 2.2f, -0.2f, 0.85f, T_WIN } };
// lareira: boca entre x -2.0 e -1.2, até y -0.42; frente do contorno em z 4.72
#define FB_X0 -2.0f
#define FB_X1 -1.2f
#define FB_Y1 -0.42f
#define FB_Z 4.72f

enum { P_BOX, P_CYL, P_ZQUAD };
enum {
  M_FLOOR = 1, M_CEIL, M_WALL, M_BACKWALL, M_FIREBOX, M_HEARTH, M_BEAM, M_MANTEL, M_SIGN, M_SHIELD, M_BANNER,
  M_WINGLASS, M_RECESS, M_SILL, M_BARREL, M_PILLAR, M_BARFRONT, M_BARTOP, M_SHELF, M_BOTTLE, M_WAX, M_BRASS,
  M_IRON, M_LGLASS, M_TABLE, M_MUG, M_FOAM, M_PEWTER, M_LOG, M_STOOL, M_TORCH, M_FRONT, M_PLINTH, M_BREAD
};
typedef struct {
  int type, mat, axis, tex;
  V lo, hi;          // caixa; no cilindro: lo = centro da base
  float r, bulge, len;
  float k[4];        // parâmetros do material (cor, semente)
  V bmin, bmax;      // caixa envolvente
} Prim;

#define MAXP 1024
static Prim PR[MAXP];
static int NP = 0;
typedef struct { int a, b; V bmin, bmax; } Group;
static Group GR[64];
static int NG = 0, gstart = 0;

static void begin_group(void) { gstart = NP; }
static void end_group(void) {
  Group g; g.a = gstart; g.b = NP;
  g.bmin = vv(1e9, 1e9, 1e9); g.bmax = vv(-1e9, -1e9, -1e9);
  for (int i = g.a; i < g.b; i++) {
    g.bmin = vv(minf(g.bmin.x, PR[i].bmin.x), minf(g.bmin.y, PR[i].bmin.y), minf(g.bmin.z, PR[i].bmin.z));
    g.bmax = vv(maxf(g.bmax.x, PR[i].bmax.x), maxf(g.bmax.y, PR[i].bmax.y), maxf(g.bmax.z, PR[i].bmax.z));
  }
  GR[NG++] = g;
}
static Prim *box(float x0, float y0, float z0, float x1, float y1, float z1, int mat) {
  Prim *p = &PR[NP++]; memset(p, 0, sizeof *p);
  p->type = P_BOX; p->mat = mat; p->lo = vv(x0, y0, z0); p->hi = vv(x1, y1, z1);
  p->bmin = p->lo; p->bmax = p->hi; return p;
}
static Prim *cyl(int axis, float cx, float cy, float cz, float len, float r, float bulge, int mat) {
  Prim *p = &PR[NP++]; memset(p, 0, sizeof *p);
  p->type = P_CYL; p->mat = mat; p->axis = axis; p->lo = vv(cx, cy, cz); p->len = len; p->r = r; p->bulge = bulge;
  float R = r + bulge + 1e-3f;
  V e = vv(R, R, R); V c2 = p->lo;
  if (axis == 0) { e.x = 0; c2.x += len; } else if (axis == 1) { e.y = 0; c2.y += len; } else { e.z = 0; c2.z += len; }
  p->bmin = sub(vv(minf(p->lo.x, c2.x), minf(p->lo.y, c2.y), minf(p->lo.z, c2.z)), e);
  p->bmax = add(vv(maxf(p->lo.x, c2.x), maxf(p->lo.y, c2.y), maxf(p->lo.z, c2.z)), e);
  return p;
}
static Prim *zquad(float x0, float y0, float x1, float y1, float z, int mat, int texid) {
  Prim *p = &PR[NP++]; memset(p, 0, sizeof *p);
  p->type = P_ZQUAD; p->mat = mat; p->tex = texid; p->lo = vv(x0, y0, z); p->hi = vv(x1, y1, z);
  p->bmin = vv(x0, y0, z - 1e-3f); p->bmax = vv(x1, y1, z + 1e-3f); return p;
}

// lanterna pendurada: (x, y = topo do vidro, z)
static void lantern(float x, float y, float z, float topY) {
  box(x - 0.006f, y + 0.03f, z - 0.006f, x + 0.006f, topY, z + 0.006f, M_IRON);                  // corrente
  box(x - 0.055f, y, z - 0.055f, x + 0.055f, y + 0.03f, z + 0.055f, M_IRON);                      // tampa
  box(x - 0.03f, y + 0.03f, z - 0.03f, x + 0.03f, y + 0.05f, z + 0.03f, M_IRON);
  box(x - 0.045f, y - 0.15f, z - 0.045f, x + 0.045f, y, z + 0.045f, M_LGLASS);                    // vidro aceso
  for (int i = 0; i < 4; i++) {                                                                    // colunas
    float sx = (i & 1) ? 1 : -1, sz = (i & 2) ? 1 : -1;
    box(x + sx * 0.05f - 0.007f, y - 0.15f, z + sz * 0.05f - 0.007f, x + sx * 0.05f + 0.007f, y, z + sz * 0.05f + 0.007f, M_IRON);
  }
  box(x - 0.058f, y - 0.175f, z - 0.058f, x + 0.058f, y - 0.15f, z + 0.058f, M_IRON);             // base
}

static void tankard(float x, float y, float z, float r, float h) {
  cyl(1, x, y, z, h, r, 0.004f, M_MUG);
  cyl(1, x, y + h - 0.004f, z, 0.012f, r * 0.92f, 0.0f, M_FOAM);
  box(x + r - 0.005f, y + h * 0.25f, z - 0.008f, x + r + 0.035f, y + h * 0.75f, z + 0.008f, M_MUG);  // alça
}

static void build_scene(void) {
  // ---- lareira
  begin_group();
  box(-2.47f, FLOOR_Y, 4.42f, -0.73f, -1.19f, 5.0f, M_HEARTH)->k[0] = 1;                 // laje
  box(-2.35f, -1.19f, FB_Z, FB_X0, 0.32f, 5.0f, M_HEARTH);                                 // ombreiras
  box(FB_X1, -1.19f, FB_Z, -0.85f, 0.32f, 5.0f, M_HEARTH);
  box(FB_X0, FB_Y1, FB_Z, FB_X1, 0.32f, 5.0f, M_HEARTH)->k[0] = 2;                         // lintel
  box(-2.52f, 0.32f, 4.6f, -0.68f, 0.45f, 5.0f, M_MANTEL);                                 // consolo
  box(-2.47f, 0.17f, 4.64f, -2.35f, 0.32f, FB_Z, M_MANTEL);                                // mãos-francesas
  box(-0.85f, 0.17f, 4.64f, -0.73f, 0.32f, FB_Z, M_MANTEL);
  box(-2.1f, 0.45f, 4.8f, -1.1f, CEIL_Y, 5.0f, M_HEARTH)->k[0] = 3;                        // chaminé
  // lenha e cães de ferro
  cyl(0, -1.92f, -1.12f, 4.93f, 0.62f, 0.062f, 0, M_LOG)->k[0] = 1;
  cyl(0, -1.86f, -1.13f, 4.81f, 0.52f, 0.056f, 0, M_LOG)->k[0] = 2;
  cyl(0, -1.74f, -1.02f, 4.87f, 0.34f, 0.046f, 0, M_LOG)->k[0] = 3;
  box(-1.96f, -1.19f, 4.74f, -1.93f, -1.0f, 4.77f, M_IRON);
  box(-1.27f, -1.19f, 4.74f, -1.24f, -1.0f, 4.77f, M_IRON);
  box(-1.97f, -1.19f, 4.74f, -1.23f, -1.16f, 4.96f, M_IRON)->k[0] = 1;
  // velas, jarra e caneca sobre o consolo
  cyl(1, -2.2f, 0.45f, 4.8f, 0.02f, 0.042f, 0, M_BRASS);
  cyl(1, -2.2f, 0.47f, 4.8f, 0.11f, 0.021f, 0, M_WAX);
  cyl(1, -1.0f, 0.45f, 4.8f, 0.02f, 0.042f, 0, M_BRASS);
  cyl(1, -1.0f, 0.47f, 4.8f, 0.11f, 0.021f, 0, M_WAX);
  cyl(1, -1.78f, 0.45f, 4.82f, 0.17f, 0.04f, 0.022f, M_PEWTER);
  cyl(1, -1.78f, 0.62f, 4.82f, 0.03f, 0.026f, 0, M_PEWTER);
  tankard(-1.4f, 0.45f, 4.8f, 0.038f, 0.11f);
  // escudo
  Prim *sh = cyl(2, -1.6f, 0.97f, 4.752f, 0.048f, 0.24f, 0, M_SHIELD); sh->tex = T_SHIELD;
  end_group();

  // ---- parede do fundo: placa, estandartes, peitoris
  begin_group();
  Prim *sg = box(0.15f, 1.0f, 4.95f, 2.25f, 1.32f, 5.0f, M_SIGN); sg->tex = T_SIGN;
  float bx[3] = { -2.75f, -0.35f, 2.72f }; int bt[3] = { T_BGREEN, T_BRED, T_BBLUE };
  for (int i = 0; i < 3; i++) {
    zquad(bx[i] - 0.24f, 0.51f, bx[i] + 0.24f, 1.45f, 4.93f, M_BANNER, bt[i]);
    cyl(0, bx[i] - 0.3f, 1.462f, 4.935f, 0.6f, 0.013f, 0, M_IRON);
    cyl(0, bx[i] - 0.315f, 1.462f, 4.935f, 0.02f, 0.024f, 0, M_BRASS);
    cyl(0, bx[i] + 0.295f, 1.462f, 4.935f, 0.02f, 0.024f, 0, M_BRASS);
    box(bx[i] - 0.004f, 1.462f, 4.93f, bx[i] + 0.004f, 1.55f, 4.94f, M_IRON);
  }
  for (int i = 0; i < 2; i++) box(WINS[i].x0 - 0.07f, WINS[i].y0 - 0.07f, 4.88f, WINS[i].x1 + 0.07f, WINS[i].y0, 5.0f, M_SILL);
  // rodapé/cimalha da parede do fundo
  box(-0.73f, -0.4f, 4.975f, SIDE_X, -0.34f, 5.0f, M_SILL);
  box(-SIDE_X, -0.4f, 4.975f, -2.47f, -0.34f, 5.0f, M_SILL);
  end_group();

  // ---- vigas e pilares
  begin_group();
  float bz[3] = { 1.4f, 2.8f, 4.2f };
  for (int i = 0; i < 3; i++) box(-SIDE_X, 1.36f, bz[i] - 0.11f, SIDE_X, CEIL_Y, bz[i] + 0.11f, M_BEAM)->k[0] = i;
  box(-SIDE_X, 1.4f, 4.84f, SIDE_X, CEIL_Y, 5.0f, M_BEAM)->k[0] = 7;
  box(-SIDE_X, 1.4f, -0.8f, -3.06f, CEIL_Y, 5.0f, M_BEAM)->k[0] = 8;
  box(3.06f, 1.4f, -0.8f, SIDE_X, CEIL_Y, 5.0f, M_BEAM)->k[0] = 9;
  for (int s = -1; s <= 1; s += 2) {
    float px = s * 1.95f;
    box(px - 0.1f, FLOOR_Y, 2.7f, px + 0.1f, CEIL_Y, 2.9f, M_PILLAR)->k[0] = s;
    box(px - 0.135f, 1.22f, 2.665f, px + 0.135f, 1.36f, 2.935f, M_BEAM)->k[0] = 4;
    box(px - 0.13f, FLOOR_Y, 2.67f, px + 0.13f, -1.13f, 2.93f, M_PLINTH);
  }
  end_group();

  // ---- barris (canto esquerdo) e tocha
  begin_group();
  cyl(1, -2.9f, FLOOR_Y, 4.62f, 0.66f, 0.245f, 0.035f, M_BARREL)->k[0] = 1;
  cyl(1, -2.9f, FLOOR_Y, 4.05f, 0.66f, 0.245f, 0.035f, M_BARREL)->k[0] = 2;
  cyl(1, -2.9f, FLOOR_Y + 0.66f, 4.62f, 0.44f, 0.18f, 0.026f, M_BARREL)->k[0] = 3;
  cyl(1, -2.38f, FLOOR_Y, 4.28f, 0.62f, 0.225f, 0.032f, M_BARREL)->k[0] = 4;
  cyl(1, -2.92f, FLOOR_Y, 3.4f, 0.6f, 0.235f, 0.032f, M_BARREL)->k[0] = 5;
  tankard(-2.95f, FLOOR_Y + 0.6f, 3.36f, 0.04f, 0.115f);
  // tocha na parede esquerda
  box(-3.2f, 0.25f, 3.27f, -3.12f, 0.33f, 3.33f, M_IRON);
  cyl(1, -3.1f, 0.22f, 3.3f, 0.36f, 0.022f, 0, M_TORCH);
  cyl(1, -3.1f, 0.55f, 3.3f, 0.08f, 0.04f, 0.008f, M_IRON)->k[0] = 1;
  end_group();

  // ---- balcão do bar
  begin_group();
  box(2.28f, FLOOR_Y, 2.4f, 2.7f, -0.26f, 4.96f, M_BARFRONT);
  box(2.2f, -0.26f, 2.32f, 2.75f, -0.19f, 4.96f, M_BARTOP);
  box(2.255f, FLOOR_Y, 2.375f, 2.72f, -1.14f, 4.96f, M_PLINTH);
  cyl(2, 2.19f, -1.06f, 2.42f, 2.54f, 0.018f, 0, M_BRASS);
  for (int i = 0; i < 4; i++) box(2.2f, -1.25f, 2.6f + i * 0.7f - 0.01f, 2.29f, -1.05f, 2.6f + i * 0.7f + 0.01f, M_BRASS);
  tankard(2.42f, -0.19f, 2.78f, 0.04f, 0.115f);
  tankard(2.52f, -0.19f, 3.12f, 0.04f, 0.115f);
  tankard(2.4f, -0.19f, 4.3f, 0.04f, 0.115f);
  // barrilete com torneira no balcão
  cyl(2, 2.5f, -0.04f, 3.7f, 0.34f, 0.12f, 0.025f, M_BARREL)->k[0] = 6;
  box(2.42f, -0.19f, 3.74f, 2.58f, -0.13f, 3.78f, M_BEAM);
  box(2.42f, -0.19f, 3.96f, 2.58f, -0.13f, 4.0f, M_BEAM);
  cyl(2, 2.5f, -0.05f, 3.62f, 0.08f, 0.012f, 0, M_BRASS);
  end_group();

  // ---- prateleiras e garrafas
  begin_group();
  float shy[2] = { 0.22f, 0.68f };
  for (int s = 0; s < 2; s++) {
    box(2.92f, shy[s] - 0.04f, 2.5f, SIDE_X, shy[s], 4.85f, M_SHELF);
    for (int b = 0; b < 3; b++) {
      float z = 2.62f + b * 1.08f;
      box(3.1f, shy[s] - 0.17f, z - 0.016f, SIDE_X, shy[s] - 0.04f, z + 0.016f, M_SHELF);
    }
    int i = 0;
    for (float z = 2.63f; z < 4.8f; z += 0.168f, i++) {
      float hsh = h2(i, s * 13 + 5);
      int kind = (int)(h2(i, s * 7 + 1) * 4);
      int ci = (int)(h2(i, s * 3 + 11) * 6);
      static const float COL[6][3] = { { 0.18f, 0.48f, 0.2f }, { 0.62f, 0.1f, 0.1f }, { 0.75f, 0.45f, 0.1f }, { 0.12f, 0.25f, 0.62f }, { 0.42f, 0.14f, 0.52f }, { 0.75f, 0.76f, 0.7f } };
      float x = 3.05f + (hsh - 0.5f) * 0.04f, y = shy[s];
      Prim *p;
      if (kind == 0) {        // garrafa de vinho
        p = cyl(1, x, y, z, 0.18f, 0.034f, 0, M_BOTTLE);
        Prim *q = cyl(1, x, y + 0.18f, z, 0.03f, 0.022f, 0, M_BOTTLE);
        Prim *n = cyl(1, x, y + 0.21f, z, 0.07f, 0.011f, 0, M_BOTTLE);
        for (int c = 0; c < 3; c++) q->k[c] = n->k[c] = COL[ci][c];
        box(x - 0.012f, y + 0.27f, z - 0.012f, x + 0.012f, y + 0.29f, z + 0.012f, M_SHELF);
      } else if (kind == 1) { // cantil redondo
        p = cyl(1, x, y, z, 0.12f, 0.038f, 0.02f, M_BOTTLE);
        Prim *n = cyl(1, x, y + 0.12f, z, 0.06f, 0.012f, 0, M_BOTTLE);
        for (int c = 0; c < 3; c++) n->k[c] = COL[ci][c];
      } else if (kind == 2) { // pote de barro
        p = cyl(1, x, y, z, 0.13f, 0.045f, 0.012f, M_MUG);
        p->k[3] = 1;
      } else {                // garrafa alta
        p = cyl(1, x, y, z, 0.22f, 0.028f, 0, M_BOTTLE);
        Prim *n = cyl(1, x, y + 0.22f, z, 0.08f, 0.01f, 0, M_BOTTLE);
        for (int c = 0; c < 3; c++) n->k[c] = COL[ci][c];
      }
      if (p->mat == M_BOTTLE) for (int c = 0; c < 3; c++) p->k[c] = COL[ci][c];
    }
  }
  end_group();

  // ---- mesa dos fundos (frequentadores) e mesa-barril
  begin_group();
  box(-1.6f, -0.55f, 3.02f, -1.04f, -0.5f, 3.48f, M_TABLE);
  for (int i = 0; i < 4; i++) {
    float lx = (i & 1) ? -1.1f : -1.58f, lz = (i & 2) ? 3.42f : 3.04f;
    box(lx, FLOOR_Y, lz, lx + 0.045f, -0.55f, lz + 0.045f, M_TABLE);
  }
  tankard(-1.46f, -0.5f, 3.2f, 0.038f, 0.11f);
  tankard(-1.2f, -0.5f, 3.3f, 0.038f, 0.11f);
  cyl(1, -1.33f, -0.5f, 3.38f, 0.012f, 0.075f, 0, M_PEWTER);
  cyl(1, -1.33f, -0.488f, 3.38f, 0.04f, 0.045f, 0.012f, M_BREAD);
  for (int s = 0; s < 2; s++) {
    float sx = s ? -0.86f : -1.78f;
    cyl(1, sx, -0.88f, 3.25f, 0.05f, 0.15f, 0, M_STOOL);
    for (int i = 0; i < 3; i++) {
      float a = i * 2.094f + 0.4f;
      box(sx + cosf(a) * 0.09f - 0.018f, FLOOR_Y, 3.25f + sinf(a) * 0.09f - 0.018f, sx + cosf(a) * 0.09f + 0.018f, -0.88f, 3.25f + sinf(a) * 0.09f + 0.018f, M_STOOL);
    }
  }
  // mesa-barril perto da janela, com vela e caneca
  cyl(1, 1.62f, FLOOR_Y, 3.5f, 0.72f, 0.2f, 0.03f, M_BARREL)->k[0] = 7;
  cyl(1, 1.58f, -0.53f, 3.42f, 0.015f, 0.03f, 0, M_BRASS);
  cyl(1, 1.58f, -0.515f, 3.42f, 0.07f, 0.018f, 0, M_WAX);
  tankard(1.7f, -0.53f, 3.56f, 0.036f, 0.105f);
  cyl(1, 1.25f, -0.88f, 3.55f, 0.05f, 0.15f, 0, M_STOOL);
  for (int i = 0; i < 3; i++) {
    float a = i * 2.094f + 1.1f;
    box(1.25f + cosf(a) * 0.09f - 0.018f, FLOOR_Y, 3.55f + sinf(a) * 0.09f - 0.018f, 1.25f + cosf(a) * 0.09f + 0.018f, -0.88f, 3.55f + sinf(a) * 0.09f + 0.018f, M_STOOL);
  }
  end_group();

  // ---- lanternas
  begin_group();
  lantern(-1.1f, 0.95f, 2.4f, 1.36f);
  lantern(1.1f, 0.95f, 2.4f, 1.36f);
  lantern(1.2f, 0.78f, 3.9f, CEIL_Y);
  lantern(2.5f, 0.38f, 3.6f, CEIL_Y);
  end_group();
}

// ------------------------------------------------------------------ interseções
typedef struct { float t; int prim; int mat; V n; int face; float u, v; } Hit;

static inline int slab(V o, V inv, V bmin, V bmax, float tmax, float *tn) {
  float t1 = (bmin.x - o.x) * inv.x, t2 = (bmax.x - o.x) * inv.x;
  float tmin = minf(t1, t2), tmx = maxf(t1, t2);
  t1 = (bmin.y - o.y) * inv.y; t2 = (bmax.y - o.y) * inv.y;
  tmin = maxf(tmin, minf(t1, t2)); tmx = minf(tmx, maxf(t1, t2));
  t1 = (bmin.z - o.z) * inv.z; t2 = (bmax.z - o.z) * inv.z;
  tmin = maxf(tmin, minf(t1, t2)); tmx = minf(tmx, maxf(t1, t2));
  *tn = tmin;
  return tmx >= maxf(tmin, 1e-5f) && tmin < tmax;
}

static int hit_box(const Prim *p, V o, V d, V inv, float tmax, Hit *h) {
  float tn[3], tf[3];
  float a = (p->lo.x - o.x) * inv.x, b = (p->hi.x - o.x) * inv.x; tn[0] = minf(a, b); tf[0] = maxf(a, b);
  a = (p->lo.y - o.y) * inv.y; b = (p->hi.y - o.y) * inv.y; tn[1] = minf(a, b); tf[1] = maxf(a, b);
  a = (p->lo.z - o.z) * inv.z; b = (p->hi.z - o.z) * inv.z; tn[2] = minf(a, b); tf[2] = maxf(a, b);
  int ax = 0; float t0 = tn[0];
  if (tn[1] > t0) { t0 = tn[1]; ax = 1; }
  if (tn[2] > t0) { t0 = tn[2]; ax = 2; }
  float t1 = minf(tf[0], minf(tf[1], tf[2]));
  if (t1 < t0 || t0 < 1e-4f || t0 >= tmax) return 0;
  h->t = t0; h->face = ax * 2 + (axisv(d, ax) > 0 ? 0 : 1);
  h->n = vv(0, 0, 0);
  if (ax == 0) h->n.x = d.x > 0 ? -1 : 1; else if (ax == 1) h->n.y = d.y > 0 ? -1 : 1; else h->n.z = d.z > 0 ? -1 : 1;
  return 1;
}

static inline float cyl_r(const Prim *p, float s) {
  float q = 2 * s / p->len - 1; return p->r + p->bulge * (1 - q * q);
}

static int hit_cyl(const Prim *p, V o, V d, float tmax, Hit *h) {
  int a = p->axis, i = a == 0 ? 1 : 0, j = a == 2 ? 1 : 2;
  float oa = axisv(o, a) - axisv(p->lo, a), da = axisv(d, a);
  float oi = axisv(o, i) - axisv(p->lo, i), di = axisv(d, i);
  float oj = axisv(o, j) - axisv(p->lo, j), dj = axisv(d, j);
  float R = p->r + p->bulge;
  float A = di * di + dj * dj, B = oi * di + oj * dj, C = oi * oi + oj * oj - R * R;
  float best = tmax; int got = 0; int face = 0; float bs = 0;
  // tampas (raio p->r)
  if (fabsf(da) > 1e-7f) {
    for (int c = 0; c < 2; c++) {
      float t = ((c ? p->len : 0) - oa) / da;
      if (t > 1e-4f && t < best) {
        float x = oi + t * di, y = oj + t * dj;
        if (x * x + y * y <= p->r * p->r) { best = t; got = 1; face = 1 + c; }
      }
    }
  }
  if (A > 1e-9f) {
    float disc = B * B - A * C;
    if (disc >= 0) {
      float sq = sqrtf(disc);
      float t0 = (-B - sq) / A, t1 = (-B + sq) / A;
      if (p->bulge <= 0) {
        float t = t0;
        if (t > 1e-4f && t < best) { float s = oa + t * da; if (s >= 0 && s <= p->len) { best = t; got = 1; face = 0; bs = s; } }
        if (!got || face != 0) {
          t = t1; // por dentro (sombra saindo de um objeto) – raro; ignora
        }
      } else {
        // barril: marcha entre a entrada e a saída do cilindro envolvente
        float ta = maxf(t0, 1e-4f), tb = minf(t1, best);
        if (ta < tb) {
          int N = 20; float prev = ta; int found = 0;
          for (int k = 0; k <= N; k++) {
            float t = ta + (tb - ta) * k / N;
            float s = oa + t * da;
            if (s < 0 || s > p->len) { prev = t; continue; }
            float x = oi + t * di, y = oj + t * dj;
            float r = cyl_r(p, s);
            if (x * x + y * y <= r * r) {
              float lo = prev, hi = t;
              for (int it = 0; it < 10; it++) {
                float m = 0.5f * (lo + hi);
                float sm = oa + m * da; float xm = oi + m * di, ym = oj + m * dj; float rm = cyl_r(p, clampf(sm, 0, p->len));
                if (xm * xm + ym * ym <= rm * rm && sm >= 0 && sm <= p->len) hi = m; else lo = m;
              }
              if (hi < best) { best = hi; got = 1; face = 0; bs = oa + hi * da; }
              found = 1; break;
            }
            prev = t;
          }
          (void)found;
        }
      }
    }
  }
  if (!got) return 0;
  h->t = best; h->face = face;
  if (face == 0) {
    float x = oi + best * di, y = oj + best * dj;
    float rl = sqrtf(x * x + y * y) + 1e-9f;
    float q = 2 * bs / p->len - 1;
    float drds = p->bulge > 0 ? -4 * p->bulge * q / p->len : 0;
    float n3[3] = { 0, 0, 0 };
    n3[i] = x / rl; n3[j] = y / rl; n3[a] = -drds;
    h->n = nrm(vv(n3[0], n3[1], n3[2]));
    h->u = atan2f(y, x); h->v = bs;
  } else {
    float n3[3] = { 0, 0, 0 }; n3[a] = face == 1 ? -1 : 1;
    h->n = vv(n3[0], n3[1], n3[2]);
    h->u = oi + best * di; h->v = oj + best * dj;
  }
  return 1;
}

static int hit_zquad(const Prim *p, V o, V d, float tmax, Hit *h) {
  if (fabsf(d.z) < 1e-7f) return 0;
  float t = (p->lo.z - o.z) / d.z;
  if (t < 1e-4f || t >= tmax) return 0;
  float x = o.x + t * d.x, y = o.y + t * d.y;
  if (x < p->lo.x || x > p->hi.x || y < p->lo.y || y > p->hi.y) return 0;
  float u = (x - p->lo.x) / (p->hi.x - p->lo.x), v = (p->hi.y - y) / (p->hi.y - p->lo.y);
  if (tex_alpha_nearest(p->tex, u, v) < 0.5f) return 0;
  h->t = t; h->n = vv(0, 0, d.z > 0 ? -1 : 1); h->u = u; h->v = v; h->face = 0;
  return 1;
}

static int window_at(float x, float y) {
  for (int w = 0; w < 2; w++) {
    const Win *W = &WINS[w];
    if (x > W->x0 && x < W->x1 && y > W->y0 && y < W->y1) {
      float u = (x - W->x0) / (W->x1 - W->x0), v = (W->y1 - y) / (W->y1 - W->y0);
      if (tex_alpha_nearest(W->tex, u, v) > 0.1f) return w;
    }
  }
  return -1;
}

// Interseção com as superfícies da sala (chão, teto, paredes; janelas com recuo e vidro).
static int hit_room(V o, V d, float tmax, Hit *h) {
  float best = tmax; int got = 0;
  #define TRYP(cond, tt, nx, ny, nz, m) if (cond) { float t_ = (tt); if (t_ > 1e-4f && t_ < best) { best = t_; got = 1; h->n = vv(nx, ny, nz); h->mat = m; } }
  TRYP(d.y < 0, (FLOOR_Y - o.y) / d.y, 0, 1, 0, M_FLOOR);
  TRYP(d.y > 0, (CEIL_Y - o.y) / d.y, 0, -1, 0, M_CEIL);
  TRYP(d.x < 0, (-SIDE_X - o.x) / d.x, 1, 0, 0, M_WALL);
  TRYP(d.x > 0, (SIDE_X - o.x) / d.x, -1, 0, 0, M_WALL);
  TRYP(d.z < 0, (FRONT_Z - o.z) / d.z, 0, 0, 1, M_FRONT);
  if (d.z > 0) {
    float t = (BACK_Z - o.z) / d.z;
    if (t > 1e-4f && t < best) {
      float x = o.x + t * d.x, y = o.y + t * d.y;
      int w = (o.z < BACK_Z - 1e-3f) ? window_at(x, y) : -1;
      if (w < 0) { best = t; got = 1; h->n = vv(0, 0, -1); h->mat = M_BACKWALL; }
      else {
        // dentro do recuo da janela: paredes do vão e o vidro
        const Win *W = &WINS[w];
        float tb = (GLASS_Z - o.z) / d.z; int m = M_WINGLASS; V n = vv(0, 0, -1);
        if (d.x < 0) { float tt = (W->x0 - o.x) / d.x; if (tt > t && tt < tb) { tb = tt; m = M_RECESS; n = vv(1, 0, 0); } }
        if (d.x > 0) { float tt = (W->x1 - o.x) / d.x; if (tt > t && tt < tb) { tb = tt; m = M_RECESS; n = vv(-1, 0, 0); } }
        if (d.y < 0) { float tt = (W->y0 - o.y) / d.y; if (tt > t && tt < tb) { tb = tt; m = M_SILL; n = vv(0, 1, 0); } }
        if (d.y > 0) { float tt = (W->y1 - o.y) / d.y; if (tt > t && tt < tb) { tb = tt; m = M_RECESS; n = vv(0, -1, 0); } }
        if (tb < best) { best = tb; got = 1; h->n = n; h->mat = m; h->face = w; }
      }
    }
  }
  if (got) { h->t = best; h->prim = -1; }
  return got;
}

static int trace(V o, V d, float tmax, Hit *h, int any) {
  V inv = vv(1.0f / (fabsf(d.x) > 1e-9f ? d.x : 1e-9f), 1.0f / (fabsf(d.y) > 1e-9f ? d.y : 1e-9f), 1.0f / (fabsf(d.z) > 1e-9f ? d.z : 1e-9f));
  Hit tmp; int got = 0; float best = tmax;
  for (int g = 0; g < NG; g++) {
    float tn;
    if (!slab(o, inv, GR[g].bmin, GR[g].bmax, best, &tn)) continue;
    for (int i = GR[g].a; i < GR[g].b; i++) {
      const Prim *p = &PR[i];
      if (!slab(o, inv, p->bmin, p->bmax, best, &tn)) continue;
      int r = 0;
      if (p->type == P_BOX) r = hit_box(p, o, d, inv, best, &tmp);
      else if (p->type == P_CYL) r = hit_cyl(p, o, d, best, &tmp);
      else r = hit_zquad(p, o, d, best, &tmp);
      if (r) {
        if (any) return 1;
        best = tmp.t; *h = tmp; h->prim = i; h->mat = p->mat; got = 1;
      }
    }
  }
  if (hit_room(o, d, best, &tmp)) {
    if (any) return 1;
    *h = tmp; got = 1;
  }
  return got;
}

// ------------------------------------------------------------------ materiais
typedef struct { V alb, n, emit; float spec, shin, cav; } Surf;

// madeira em tábuas: u atravessa as tábuas, v corre ao longo do veio
static void wood(float u, float v, float pw, float pl, int seed, V base, float gap, V *alb, float *gu, float *gv, float *cav) {
  float uu = u / pw + 1000; int i = (int)floorf(uu); float fu = uu - i;
  float off = h2(i, seed) * pl;
  float vq = (v + off) / pl + 1000; int j = (int)floorf(vq); float fv = vq - j;
  float hv = h3(i, j, seed);
  float w1 = fbm(u * 2.2f + i * 7.3f, v * 0.45f, seed * 1.7f + j, 3);
  float ring = (fu * pw + (w1 - 0.5f) * 0.11f + v * 0.004f) * 70.0f + hv * 13.0f;
  float r = fractf(ring);
  float rl = smooth(0.0f, 0.2f, r) * (1 - smooth(0.45f, 1.0f, r));
  float fib = vn3(u * 260.0f + i * 3, v * 9.0f, (float)seed);
  float big = fbm(u * 1.3f + 4, v * 0.35f, (float)seed + 2, 2);
  float tone = 0.78f + 0.3f * (hv - 0.5f) + 0.16f * rl - 0.16f * fib + 0.2f * (big - 0.5f);
  V c = scl(base, tone);
  c = mulv(c, vv(1 + 0.08f * (hv - 0.5f), 1 - 0.02f * (hv - 0.5f), 1 - 0.1f * (hv - 0.5f)));
  // nós
  float kz = v * 1.6f + i * 3.7f; int kj = (int)floorf(kz);
  if (h3(i, kj, seed + 9) > 0.82f) {
    float dx = (fu - 0.3f - 0.4f * h3(i, kj, seed + 3)) * pw, dz = (fractf(kz) - 0.5f) / 1.6f;
    float dk = sqrtf(dx * dx * 1.0f + dz * dz * 0.18f);
    float kr = 0.006f + 0.006f * h3(i, kj, seed + 4);
    if (dk < kr * 2.6f) {
      float ringk = 0.5f + 0.5f * sinf(dk * 900.0f);
      float k = 1 - smooth(kr * 0.6f, kr * 2.6f, dk);
      c = scl(c, 1 - 0.32f * k * (0.6f + 0.4f * ringk));
    }
  }
  float du = minf(fu, 1 - fu) * pw, dv = minf(fv, 1 - fv) * pl;
  *gu = 0; *gv = 0; *cav = 0;
  float bev = gap * 2.2f;
  if (du < gap || dv < gap * 0.8f) { c = scl(c, 0.22f); *cav = 1; }
  else {
    if (du < bev) { float s = (bev - du) / bev; *gu = (fu < 0.5f ? 1 : -1) * s * 0.55f; c = scl(c, 1 - 0.25f * s); }
    if (dv < bev) { float s = (bev - dv) / bev; *gv = (fv < 0.5f ? 1 : -1) * s * 0.55f; c = scl(c, 1 - 0.25f * s); }
    float e = 0.004f;
    float n0 = vn3(u * 260.0f + i * 3, v * 9.0f, (float)seed + 0.5f);
    float n1 = vn3((u + e) * 260.0f + i * 3, v * 9.0f, (float)seed + 0.5f);
    *gu += (n1 - n0) / e * 0.0009f;
    float rr = fractf(ring + 0.08f);
    float rl2 = smooth(0.0f, 0.2f, rr) * (1 - smooth(0.45f, 1.0f, rr));
    *gu += (rl2 - rl) * 0.35f;
  }
  *alb = c;
}

// pedras irregulares com argamassa
static void stone(float u, float v, int seed, float bh, float bw, V tint, V *alb, float *gu, float *gv, float *cav) {
  float u0 = u, v0 = v;
  u += (fbm(u0 * 1.7f, v0 * 1.7f, seed + 0.7f, 3) - 0.5f) * 0.09f;
  v += (fbm(u0 * 2.3f + 5.1f, v0 * 0.9f, seed + 1.3f, 3) - 0.5f) * 0.07f;
  float vq = v / bh + 1000; int row = (int)floorf(vq); float fy = vq - row;
  float uu = u + h2(row, seed) * bw + 1000;
  int k = (int)floorf(uu / bw);
  #define BND(kk) ((kk) * bw + (h2((kk), row * 7 + seed) - 0.5f) * 0.36f * bw)
  float b0 = BND(k), b1 = BND(k + 1);
  if (uu < b0) { k--; b1 = b0; b0 = BND(k); } else if (uu >= b1) { k++; b0 = b1; b1 = BND(k + 1); }
  float dl = uu - b0, dr = b1 - uu, db = fy * bh, dt = (1 - fy) * bh;
  float w = h3(k, row, seed);
  // cantos arredondados: distância ao contorno com raio
  float du = minf(dl, dr), dv = minf(db, dt);
  float rc = 0.05f;
  float e;
  if (du < rc && dv < rc) e = rc - sqrtf((rc - du) * (rc - du) + (rc - dv) * (rc - dv)); else e = minf(du, dv);
  float wob = (fbm(u * 9.0f, v * 9.0f, seed * 0.37f, 3) - 0.5f) * 0.03f;
  e += wob;
  float mw = 0.006f;
  *gu = 0; *gv = 0; *cav = 0;
  float n = fbm(u * 13.0f + w * 9, v * 13.0f, seed + 0.3f, 4);
  if (e < mw) {
    float m = 0.42f + 0.2f * n;
    *alb = scl(vv(0.36f, 0.32f, 0.27f), m);
    *cav = 1 - smooth(0, mw, e) * 0.5f;
    return;
  }
  V warm = vv(0.56f, 0.45f, 0.35f), cool = vv(0.46f, 0.43f, 0.40f), dark = vv(0.36f, 0.31f, 0.27f);
  float hc = h3(k, row, seed + 1);
  V c = hc < 0.5f ? mixv(warm, cool, hc * 2) : mixv(cool, dark, (hc - 0.5f) * 2);
  c = scl(c, 0.78f + 0.34f * w);
  c = mulv(c, tint);
  float spk = vn3(u * 90.0f, v * 90.0f, (float)seed);
  c = scl(c, 0.8f + 0.42f * n - 0.12f * spk);
  // manchas escuras e desgaste claro nas arestas
  float stain = fbm(u * 3.0f + 7, v * 3.0f, seed + 5.0f, 3);
  c = scl(c, 1 - 0.3f * smooth(0.55f, 0.8f, stain));
  float bev = 0.06f;
  float ee = e - mw;
  if (ee < bev) {
    float s = 1 - ee / bev;
    float sl = s * s * 1.1f;
    // direção: para longe da borda mais próxima
    if (du < dv) *gu = (dl < dr ? 1 : -1) * sl; else *gv = (db < dt ? 1 : -1) * sl;
    c = scl(c, 1 + 0.12f * s);
    *cav = s * 0.35f;
  }
  float ex = 0.003f;
  float n1 = fbm((u + ex) * 13.0f + w * 9, v * 13.0f, seed + 0.3f, 4);
  float n2 = fbm(u * 13.0f + w * 9, (v + ex) * 13.0f, seed + 0.3f, 4);
  *gu += (n1 - n) / ex * 0.012f;
  *gv += (n2 - n) / ex * 0.012f;
  *alb = c;
}

static V perturb(V n, V T, V B, float gu, float gv) {
  return nrm(sub(n, add(scl(T, gu), scl(B, gv))));
}

static float soot_near_fire(V p) {
  // fuligem: mais forte sobre a boca da lareira e subindo pela chaminé
  float cx = -1.6f;
  float dx = fabsf(p.x - cx);
  float up = p.y - FB_Y1;
  float s = 0;
  if (p.z > 4.6f && up > -0.1f) s = (1 - smooth(0.25f, 0.62f, dx + up * 0.12f)) * (1 - smooth(0.0f, 1.3f, up));
  return clampf(s, 0, 1);
}

static void barrel_side(const Prim *p, const Hit *h, V P, Surf *s, V *T, V *B) {
  float th = h->u, sv = h->v / p->len;
  int seed = (int)p->k[0] * 31 + 3;
  int ns = 18;
  float a = (th + PI) / (2 * PI) * ns;
  int st = (int)floorf(a); float fa = a - st;
  float hv = h2(st, seed);
  float grain = fbm(fa * 2.0f + st * 5, sv * 7.0f, (float)seed, 3);
  float fib = vn3(fa * 30.0f + st * 3, h->v * 40.0f, (float)seed);
  V base = vv(0.50f, 0.31f, 0.16f);
  V c = scl(base, 0.72f + 0.25f * hv + 0.25f * (grain - 0.5f) - 0.12f * fib);
  float gu = 0, gv = 0, cav = 0;
  float dfa = minf(fa, 1 - fa);
  if (dfa < 0.04f) { c = scl(c, 0.3f); cav = 1; }
  else if (dfa < 0.14f) { gu = (fa < 0.5f ? 1 : -1) * (0.14f - dfa) * 3.0f; }
  // aros de ferro
  static const float HO[4][2] = { { 0.08f, 0.15f }, { 0.27f, 0.32f }, { 0.68f, 0.73f }, { 0.85f, 0.92f } };
  int hoop = 0;
  for (int i = 0; i < 4; i++) {
    if (sv > HO[i][0] && sv < HO[i][1]) {
      hoop = 1;
      float m = fbm(th * 6.0f, sv * 40.0f, 7.0f, 3);
      c = scl(vv(0.16f, 0.15f, 0.14f), 0.75f + 0.5f * m);
      float e1 = (sv - HO[i][0]) * p->len, e2 = (HO[i][1] - sv) * p->len;
      if (e1 < 0.006f) gv = -0.8f; else if (e2 < 0.006f) gv = 0.8f;
      // rebites
      float ra = fractf((th + PI) / (2 * PI) * 9) - 0.5f, rv = ((sv - (HO[i][0] + HO[i][1]) / 2) * p->len) / 0.012f;
      if (ra * ra * 40 + rv * rv < 0.35f) { c = scl(c, 1.6f); gu = ra * 3; gv += rv * 0.4f; }
    }
  }
  // desgaste: parte de baixo mais escura, poeira no topo
  c = scl(c, 0.75f + 0.25f * smooth(0.0f, 0.25f, sv));
  s->alb = c; s->cav = cav;
  s->spec = hoop ? 0.35f : 0.06f; s->shin = hoop ? 30 : 12;
  s->n = perturb(h->n, *T, *B, gu, gv);
}

static void shade_surface(const Hit *h, V P, V d, Surf *s) {
  s->emit = vv(0, 0, 0); s->spec = 0.03f; s->shin = 10; s->cav = 0; s->n = h->n;
  V n = h->n;
  V T, B;
  if (fabsf(n.y) > 0.9f) { T = vv(1, 0, 0); B = vv(0, 0, 1); }
  else if (fabsf(n.x) > 0.9f) { T = vv(0, 0, 1); B = vv(0, 1, 0); }
  else if (fabsf(n.z) > 0.9f) { T = vv(1, 0, 0); B = vv(0, 1, 0); }
  else { B = vv(0, 1, 0); T = nrm(cross(B, n)); }
  const Prim *p = h->prim >= 0 ? &PR[h->prim] : NULL;
  if (p && p->type == P_CYL && h->face == 0) {
    V ax = vv(p->axis == 0, p->axis == 1, p->axis == 2);
    B = ax; T = nrm(cross(ax, n));
  }
  float gu = 0, gv = 0, cav = 0; V c = vv(0.5f, 0.5f, 0.5f);
  switch (h->mat) {
    case M_FLOOR: {
      wood(P.x, P.z, 0.235f, 2.6f, 7, vv(0.47f, 0.30f, 0.17f), 0.004f, &c, &gu, &gv, &cav);
      // caminho gasto e manchas de cerveja
      float wear = fbm(P.x * 0.8f, P.z * 0.8f, 3.0f, 3);
      c = scl(c, 0.85f + 0.3f * wear);
      float st = fbm(P.x * 4.0f, P.z * 4.0f, 11.0f, 3);
      c = scl(c, 1 - 0.25f * smooth(0.6f, 0.75f, st));
      float sootf = 1 - smooth(0.0f, 0.9f, sqrtf((P.x + 1.6f) * (P.x + 1.6f) + (P.z - 4.9f) * (P.z - 4.9f) * 2));
      c = scl(c, 1 - 0.4f * sootf);
      s->spec = 0.14f; s->shin = 28;
      break;
    }
    case M_CEIL: {
      wood(P.x, P.z, 0.19f, 3.0f, 13, vv(0.30f, 0.19f, 0.11f), 0.004f, &c, &gu, &gv, &cav);
      c = scl(c, 0.85f - 0.25f * soot_near_fire(vv(P.x, 0.5f, P.z)));
      break;
    }
    case M_BEAM: {
      int sd = p ? (int)p->k[0] * 5 + 20 : 20;
      float u, v;
      if (fabsf(n.y) > 0.9f) { u = P.z; v = P.x; } else if (fabsf(n.z) > 0.9f) { u = P.y; v = P.x; } else { u = P.y * 0.7f + P.z; v = P.x + P.z; }
      if (p && p->hi.z - p->lo.z > 2) { // vigas laterais correm ao longo de Z
        if (fabsf(n.y) > 0.9f) { u = P.x; v = P.z; } else { u = P.y; v = P.z; }
      }
      wood(u, v, 0.5f, 9.0f, sd, vv(0.34f, 0.21f, 0.12f), 0.0f, &c, &gu, &gv, &cav);
      // marcas de enxó
      float adz = fractf(v * 5.5f + vn3(u * 6, v * 2, 1) * 0.6f);
      gv += (adz < 0.5f ? 0.18f : -0.18f) * (0.4f + 0.6f * vn3(u * 8, v * 3, 4));
      if (fabsf(n.y) > 0.9f) { T = fabsf(n.y) > 0.9f && p && p->hi.z - p->lo.z > 2 ? vv(1, 0, 0) : vv(0, 0, 1); B = (p && p->hi.z - p->lo.z > 2) ? vv(0, 0, 1) : vv(1, 0, 0); }
      else if (fabsf(n.z) > 0.9f) { T = vv(0, 1, 0); B = vv(1, 0, 0); }
      // chanfro nas arestas
      if (p) {
        float e1 = 1e9;
        if (fabsf(n.z) > 0.9f || fabsf(n.x) > 0.9f) e1 = minf(e1, minf(P.y - p->lo.y, p->hi.y - P.y));
        if (fabsf(n.y) > 0.9f) e1 = minf(e1, minf(P.z - p->lo.z, p->hi.z - P.z));
        if (e1 < 0.02f) c = scl(c, 1.25f);
      }
      c = scl(c, 1 - 0.3f * soot_near_fire(P));
      break;
    }
    case M_WALL:
    case M_BACKWALL: {
      float u = h->mat == M_BACKWALL ? P.x : P.z * (n.x > 0 ? 1 : -1) + (n.x > 0 ? 0 : 40);
      // boca da lareira: tijolos refratários enegrecidos
      if (h->mat == M_BACKWALL && P.x > FB_X0 - 0.01f && P.x < FB_X1 + 0.01f && P.y < FB_Y1) {
        stone(P.x * 1.6f, P.y * 1.5f, 41, 0.1f, 0.24f, vv(0.75f, 0.45f, 0.35f), &c, &gu, &gv, &cav);
        float glow = 1 - smooth(-1.2f, -0.55f, P.y);
        c = scl(c, 0.22f);
        float em = fbm(P.x * 9, P.y * 9, 2.0f, 3);
        s->emit = scl(vv(1.0f, 0.32f, 0.06f), 0.9f * glow * glow * (0.4f + em));
        break;
      }
      if (P.y < -0.4f) { // lambri de madeira
        wood(u, P.y, 0.16f, 4.0f, h->mat == M_BACKWALL ? 3 : (n.x > 0 ? 4 : 5), vv(0.38f, 0.23f, 0.13f), 0.0035f, &c, &gu, &gv, &cav);
        float tmp = gu; gu = gv; gv = tmp; (void)tmp;
        { float t2 = gu; gu = gv; gv = t2; }
        c = scl(c, 0.82f + 0.18f * smooth(FLOOR_Y, FLOOR_Y + 0.35f, P.y));
      } else {
        stone(u, P.y, h->mat == M_BACKWALL ? 1 : (n.x > 0 ? 4 : 9), 0.215f, 0.42f, vv(1, 1, 1), &c, &gu, &gv, &cav);
        c = scl(c, 1 - 0.55f * soot_near_fire(P));
        // umidade/fuligem perto do teto
        c = scl(c, 1 - 0.25f * smooth(0.9f, CEIL_Y, P.y));
      }
      if (h->mat == M_BACKWALL) { T = vv(1, 0, 0); B = vv(0, 1, 0); }
      else { T = vv(0, 0, n.x > 0 ? 1 : -1); B = vv(0, 1, 0); }
      break;
    }
    case M_FRONT: c = vv(0.2f, 0.13f, 0.08f); break;
    case M_HEARTH: {
      float u = fabsf(n.x) > 0.9f ? P.z * 2.0f : P.x;
      float vtx = fabsf(n.y) > 0.9f ? P.z * 2.0f : P.y;
      int sd = p ? 60 + (int)p->k[0] : 60;
      if (p && p->k[0] == 1) { // laje do chão da lareira
        stone(P.x, P.z, sd, 0.28f, 0.5f, vv(0.92f, 0.9f, 0.88f), &c, &gu, &gv, &cav);
        T = vv(1, 0, 0); B = vv(0, 0, 1);
      } else if (p && p->k[0] == 2 && fabsf(n.z) > 0.9f) { // lintel: um bloco só, com chave
        stone(P.x * 0.55f, P.y, sd, 0.37f, 0.5f, vv(1.05f, 1.0f, 0.95f), &c, &gu, &gv, &cav);
      } else {
        stone(u, vtx, sd, 0.19f, 0.36f, vv(1.06f, 1.02f, 0.97f), &c, &gu, &gv, &cav);
      }
      // dentro da boca: fuligem e brilho das brasas
      int inside = P.x > FB_X0 - 0.005f && P.x < FB_X1 + 0.005f && P.y < FB_Y1 + 0.005f && P.z > FB_Z - 0.005f;
      if (inside) {
        float glow = 1 - smooth(-1.2f, -0.5f, P.y);
        c = scl(c, 0.25f);
        s->emit = scl(vv(1.0f, 0.35f, 0.08f), 0.25f * glow);
      } else c = scl(c, 1 - 0.6f * soot_near_fire(P));
      break;
    }
    case M_MANTEL: {
      float u = fabsf(n.y) > 0.9f ? P.z : P.y;
      wood(u * 3, P.x, 0.6f, 4.0f, 77, vv(0.36f, 0.2f, 0.1f), 0.0f, &c, &gu, &gv, &cav);
      if (fabsf(n.y) > 0.9f) { T = vv(0, 0, 1); B = vv(1, 0, 0); } else { T = vv(0, 1, 0); B = vv(1, 0, 0); }
      if (p) {
        float e1 = minf(P.y - p->lo.y, p->hi.y - P.y);
        if (fabsf(n.y) > 0.9f) e1 = minf(P.z - p->lo.z, p->hi.z - P.z);
        if (e1 < 0.012f) c = scl(c, 1.3f);
      }
      s->spec = 0.12f; s->shin = 25;
      break;
    }
    case M_SIGN: {
      if (n.z < -0.9f) {
        float o[4];
        float u = (P.x - p->lo.x) / (p->hi.x - p->lo.x), v = (p->hi.y - P.y) / (p->hi.y - p->lo.y);
        tex(T_SIGN, u, v, o);
        c = vv(o[0], o[1], o[2]);
        float gold = clampf((o[0] - o[2]) * 2.2f - 0.5f, 0, 1) * clampf(o[0] * 2 - 1, 0, 1);
        s->spec = 0.06f + 0.7f * gold; s->shin = 18 + 40 * gold;
        // relevo a partir da luminância da textura
        float o2[4], o3[4];
        tex(T_SIGN, u + 0.0006f, v, o2); tex(T_SIGN, u, v + 0.004f, o3);
        float l0 = o[0] + o[1], l1 = o2[0] + o2[1], l2 = o3[0] + o3[1];
        gu = (l1 - l0) * 0.6f; gv = -(l2 - l0) * 0.6f;
      } else c = vv(0.25f, 0.14f, 0.07f);
      break;
    }
    case M_SHIELD: {
      if (h->face == 1) {
        float o[4];
        float u = (P.x - (p->lo.x - p->r)) / (2 * p->r), v = ((p->lo.y + p->r) - P.y) / (2 * p->r);
        tex(T_SHIELD, u, v, o);
        c = vv(o[0], o[1], o[2]);
        float sat = maxf(o[0], maxf(o[1], o[2])) - minf(o[0], minf(o[1], o[2]));
        float metal = clampf(1 - sat * 4, 0, 1);
        s->spec = 0.08f + 0.5f * metal; s->shin = 20 + 30 * metal;
        float o2[4], o3[4];
        tex(T_SHIELD, u + 0.003f, v, o2); tex(T_SHIELD, u, v + 0.003f, o3);
        gu = ((o2[0] + o2[1]) - (o[0] + o[1])) * 0.5f; gv = -((o3[0] + o3[1]) - (o[0] + o[1])) * 0.5f;
      } else { c = vv(0.2f, 0.19f, 0.18f); s->spec = 0.4f; s->shin = 30; }
      break;
    }
    case M_BANNER: {
      float o[4];
      tex(p->tex, h->u, h->v, o);
      c = vv(o[0], o[1], o[2]);
      float gold = clampf((o[0] - o[2]) * 2.0f - 0.5f, 0, 1) * clampf(o[1] * 2.2f - 0.8f, 0, 1);
      s->spec = 0.03f + 0.35f * gold; s->shin = 14;
      // dobras do tecido inclinam a normal
      float fold = cosf(h->u * PI * 10.0f + fbm(h->u * 3, h->v * 2, 3, 2) * 3.0f);
      gu = fold * 0.18f;
      break;
    }
    case M_WINGLASS: {
      const Win *W = &WINS[h->face];
      float u = (P.x - W->x0) / (W->x1 - W->x0), v = (W->y1 - P.y) / (W->y1 - W->y0);
      float o[4];
      tex(W->tex, u, v, o);
      if (o[3] > 0.45f && o[3] < 0.8f) { // vidro: emite o céu
        s->alb = vv(0, 0, 0);
        V sky = lin(vv(o[0], o[1], o[2]));
        s->emit = scl(sky, 1.35f);
        s->spec = 0; s->n = n; s->cav = 0;
        return;
      } else if (o[3] >= 0.8f) {
        c = vv(o[0], o[1], o[2]);
        s->spec = 0.05f;
      } else { // fora do arco: parede do vão
        stone(P.x, P.y, 90, 0.2f, 0.35f, vv(1, 1, 1), &c, &gu, &gv, &cav);
      }
      break;
    }
    case M_RECESS: {
      float u = fabsf(n.x) > 0.9f ? P.z * 3 : P.x;
      float vv_ = fabsf(n.y) > 0.9f ? P.z * 3 : P.y;
      stone(u, vv_, 91, 0.2f, 0.35f, vv(1, 1, 1), &c, &gu, &gv, &cav);
      c = scl(c, 0.9f);
      break;
    }
    case M_SILL: {
      float u = fabsf(n.y) > 0.9f ? P.z : P.y;
      wood(u * 4, P.x, 0.5f, 3.0f, 55, vv(0.42f, 0.26f, 0.14f), 0.0f, &c, &gu, &gv, &cav);
      if (fabsf(n.y) > 0.9f) { T = vv(0, 0, 1); B = vv(1, 0, 0); } else if (fabsf(n.z) > 0.9f) { T = vv(0, 1, 0); B = vv(1, 0, 0); }
      s->spec = 0.1f; s->shin = 20;
      break;
    }
    case M_PILLAR: {
      float u = fabsf(n.x) > 0.9f ? P.z : P.x;
      wood(u * 2.5f, P.y, 0.6f, 12.0f, 33 + (int)p->k[0], vv(0.40f, 0.25f, 0.13f), 0.0f, &c, &gu, &gv, &cav);
      if (fabsf(n.x) > 0.9f) { T = vv(0, 0, 1); B = vv(0, 1, 0); } else { T = vv(1, 0, 0); B = vv(0, 1, 0); }
      // chanfros verticais
      float e1 = fabsf(n.x) > 0.9f ? minf(P.z - p->lo.z, p->hi.z - P.z) : minf(P.x - p->lo.x, p->hi.x - P.x);
      if (e1 < 0.018f) { c = scl(c, 1.28f); gu += (e1 == (fabsf(n.x) > 0.9f ? P.z - p->lo.z : P.x - p->lo.x) ? 0.7f : -0.7f); }
      // marcas de entalhe na altura dos olhos
      float notch = fractf(P.y * 3.1f);
      if (P.y > -0.3f && P.y < 0.4f && notch < 0.03f) { c = scl(c, 0.5f); cav = 0.6f; }
      c = scl(c, 0.8f + 0.2f * smooth(FLOOR_Y, -0.6f, P.y));
      s->spec = 0.07f; s->shin = 16;
      break;
    }
    case M_PLINTH: {
      wood(P.y * 6, P.x + P.z, 0.5f, 3.0f, 88, vv(0.22f, 0.13f, 0.07f), 0.0f, &c, &gu, &gv, &cav);
      break;
    }
    case M_BARFRONT: {
      // painéis almofadados: tábuas verticais com moldura
      float u = fabsf(n.x) > 0.9f ? P.z : P.x;
      wood(u, P.y, 0.13f, 5.0f, 66, vv(0.42f, 0.24f, 0.12f), 0.0035f, &c, &gu, &gv, &cav);
      { float t2 = gu; gu = gv; gv = t2; }
      if (fabsf(n.x) > 0.9f) { T = vv(0, 1, 0); B = vv(0, 0, 1); }
      float pz = fractf((u - 2.4f) / 0.64f) * 0.64f;
      float py = P.y;
      float fr = 0.07f;
      int inpanel = pz > fr && pz < 0.64f - fr && py > -1.08f && py < -0.38f;
      if (inpanel) {
        float e1 = minf(minf(pz - fr, 0.64f - fr - pz), minf(py + 1.08f, -0.38f - py));
        if (e1 < 0.022f) { float k = 1 - e1 / 0.022f; c = scl(c, 1 - 0.35f * k); cav = k * 0.5f;
          if (minf(pz - fr, 0.64f - fr - pz) < minf(py + 1.08f, -0.38f - py)) gv += (pz - fr < 0.64f - fr - pz ? -1 : 1) * 0.6f * k;
          else gu += (py + 1.08f < -0.38f - py ? -1 : 1) * 0.6f * k; }
        c = scl(c, 1.08f);
      } else {
        c = scl(c, 0.82f);
      }
      s->spec = 0.12f; s->shin = 30;
      break;
    }
    case M_BARTOP: {
      float u = fabsf(n.y) > 0.9f ? P.x : P.y * 3;
      wood(u, P.z, 0.18f, 6.0f, 67, vv(0.44f, 0.26f, 0.13f), 0.0025f, &c, &gu, &gv, &cav);
      if (fabsf(n.y) > 0.9f) { T = vv(1, 0, 0); B = vv(0, 0, 1); }
      float ring = fbm(P.x * 20, P.z * 20, 4.0f, 2);
      c = scl(c, 1 - 0.15f * smooth(0.62f, 0.7f, ring));
      s->spec = 0.3f; s->shin = 60;
      break;
    }
    case M_SHELF: {
      float u = fabsf(n.y) > 0.9f ? P.x : P.y * 2;
      wood(u * 2, P.z, 0.4f, 3.0f, 44, vv(0.42f, 0.25f, 0.13f), 0.0f, &c, &gu, &gv, &cav);
      s->spec = 0.08f; s->shin = 20;
      break;
    }
    case M_BARREL: {
      if (h->face == 0) { barrel_side(p, h, P, s, &T, &B); return; }
      // tampa: tábuas + aro
      float rr = sqrtf(h->u * h->u + h->v * h->v) / p->r;
      wood(h->u, h->v, 0.06f, 1.0f, 50 + (int)p->k[0], vv(0.46f, 0.29f, 0.15f), 0.002f, &c, &gu, &gv, &cav);
      if (rr > 0.86f) { c = scl(c, 0.6f); if (rr > 0.93f) c = vv(0.16f, 0.15f, 0.14f); }
      break;
    }
    case M_BOTTLE: {
      V col = vv(p->k[0], p->k[1], p->k[2]);
      c = scl(col, 0.28f);
      float fres = powf(1 - fabsf(dot(n, d)), 3.0f);
      s->emit = add(scl(lin(col), 0.03f), scl(lin(col), 0.12f * fres));
      s->spec = 0.95f; s->shin = 160;
      // rótulo em algumas garrafas
      if (h->face == 0 && p->len > 0.1f && h2((int)(p->lo.z * 100), 3) > 0.45f) {
        float sv = h->v / p->len;
        if (sv > 0.25f && sv < 0.62f && fabsf(h->u - PI) < 1.3f) {
          c = vv(0.72f, 0.64f, 0.46f); s->spec = 0.05f; s->emit = vv(0, 0, 0);
          if (fabsf(sv - 0.44f) < 0.05f) c = vv(0.45f, 0.12f, 0.08f);
        }
      }
      break;
    }
    case M_WAX: {
      c = vv(0.9f, 0.84f, 0.7f);
      float top = p->lo.y + p->len;
      float k = smooth(top - 0.05f, top, P.y);
      s->emit = scl(vv(1.0f, 0.55f, 0.2f), 0.35f * k);
      // escorridos
      if (h->face == 0) { float dr = vn3(h->u * 3, P.y * 30, 1.0f); if (dr > 0.62f) c = scl(c, 1.05f); }
      s->spec = 0.2f; s->shin = 20;
      break;
    }
    case M_BRASS: c = vv(0.75f, 0.52f, 0.22f); s->spec = 0.7f; s->shin = 45; break;
    case M_IRON: {
      float m = fbm(P.x * 60, P.y * 60, P.z * 60, 2);
      c = scl(vv(0.2f, 0.19f, 0.18f), 0.75f + 0.5f * m);
      if (p && p->k[0] == 1 && h->face == 2 && p->axis == 1) { // copo da tocha: brasas
        c = vv(0.1f, 0.05f, 0.02f); s->emit = vv(1.2f, 0.4f, 0.08f);
      }
      s->spec = 0.35f; s->shin = 30;
      break;
    }
    case M_LGLASS: {
      float k = 0.75f + 0.25f * (1 - fabsf(P.y - (p->lo.y + p->hi.y) * 0.5f) / ((p->hi.y - p->lo.y) * 0.5f));
      s->alb = vv(0, 0, 0); s->n = n; s->cav = 0; s->spec = 0;
      s->emit = scl(vv(1.0f, 0.62f, 0.26f), 5.5f * k);
      return;
    }
    case M_TABLE: {
      float u = fabsf(n.y) > 0.9f ? P.z : P.y * 3;
      wood(u, P.x, 0.14f, 3.0f, 99, vv(0.44f, 0.27f, 0.14f), 0.003f, &c, &gu, &gv, &cav);
      if (fabsf(n.y) > 0.9f) { T = vv(0, 0, 1); B = vv(1, 0, 0); }
      s->spec = 0.15f; s->shin = 30;
      break;
    }
    case M_MUG: {
      if (p && p->k[3] == 1) { // pote de barro
        float m = fbm(h->u * 3, P.y * 30, 9.0f, 3);
        c = scl(vv(0.62f, 0.38f, 0.24f), 0.8f + 0.3f * m);
        if (fabsf(fractf(h->v / p->len * 3) - 0.5f) < 0.04f) c = scl(c, 0.6f);
        s->spec = 0.2f; s->shin = 20;
        break;
      }
      float a = (h->face == 0 ? (h->u + PI) / (2 * PI) * 12 : 0);
      int st = (int)floorf(a); float fa = a - st;
      c = scl(vv(0.5f, 0.32f, 0.17f), 0.8f + 0.25f * h2(st, 5));
      if (h->face == 0 && minf(fa, 1 - fa) < 0.05f) c = scl(c, 0.45f);
      if (h->face == 0 && p) { float sv = h->v / p->len; if ((sv > 0.18f && sv < 0.28f) || (sv > 0.72f && sv < 0.82f)) { c = vv(0.32f, 0.3f, 0.28f); s->spec = 0.6f; s->shin = 40; } }
      break;
    }
    case M_FOAM: { float m = vn3(P.x * 300, P.z * 300, 1); c = scl(vv(0.95f, 0.9f, 0.78f), 0.85f + 0.2f * m); break; }
    case M_PEWTER: { float m = fbm(P.x * 40, P.y * 40, P.z * 40, 2); c = scl(vv(0.48f, 0.47f, 0.45f), 0.8f + 0.3f * m); s->spec = 0.55f; s->shin = 35; break; }
    case M_BREAD: { float m = fbm(P.x * 80, P.y * 80, P.z * 80, 3); c = scl(vv(0.78f, 0.5f, 0.24f), 0.75f + 0.35f * m); break; }
    case M_LOG: {
      if (h->face != 0) { // ponta do tronco: anéis
        float r = sqrtf(h->u * h->u + h->v * h->v);
        float rings = 0.5f + 0.5f * sinf(r * 300.0f);
        c = scl(vv(0.5f, 0.32f, 0.17f), 0.7f + 0.3f * rings);
        s->emit = scl(vv(1.0f, 0.3f, 0.05f), 0.6f * smooth(0.6f, 0.95f, r / p->r));
        break;
      }
      float bark = fbm(h->u * 2.0f, h->v * 30.0f, p->k[0] * 3, 4);
      c = scl(vv(0.16f, 0.1f, 0.06f), 0.5f + 0.9f * bark);
      // brasa nas fendas de baixo
      float crack = smooth(0.6f, 0.75f, fbm(h->u * 3.0f + 5, h->v * 20.0f, p->k[0] * 5, 3));
      float down = smooth(0.2f, -0.6f, h->n.y);
      s->emit = scl(vv(1.0f, 0.28f, 0.04f), 2.2f * crack * (0.35f + 0.65f * down));
      gv = (bark - 0.5f) * 0.6f;
      break;
    }
    case M_STOOL: {
      float u = fabsf(n.y) > 0.9f ? P.x : h->u;
      wood(u, fabsf(n.y) > 0.9f ? P.z : P.y, 0.08f, 1.0f, 120, vv(0.4f, 0.24f, 0.12f), 0.002f, &c, &gu, &gv, &cav);
      break;
    }
    case M_TORCH: { float m = fbm(h->u * 3, P.y * 40, 2.0f, 3); c = scl(vv(0.3f, 0.18f, 0.09f), 0.6f + 0.6f * m);
      float k = smooth(0.48f, 0.56f, P.y); c = scl(c, 1 - 0.7f * k); break; }
    default: c = vv(0.5f, 0.5f, 0.5f);
  }
  s->alb = lin(vv(clampf(c.x, 0, 1.2f), clampf(c.y, 0, 1.2f), clampf(c.z, 0, 1.2f)));
  s->n = perturb(n, T, B, gu, gv);
  if (dot(s->n, d) > 0) s->n = n; // não deixa o relevo virar a normal
  s->cav = cav;
}

// ------------------------------------------------------------------ luzes
typedef struct { int kind; V p, ext; V col; float I, soft; } Light; // kind 0 esfera, 1 caixa
static Light LT[16];
static int NL = 0;
static V MOON_DIR; static V MOON_COL;
static void add_light(int kind, V p, V ext, V col, float I, float soft) {
  Light *l = &LT[NL++]; l->kind = kind; l->p = p; l->ext = ext; l->col = col; l->I = I; l->soft = soft;
}
static void build_lights(void) {
  add_light(1, vv(-1.6f, -0.88f, 4.82f), vv(0.25f, 0.17f, 0.04f), vv(1.0f, 0.46f, 0.15f), 3.4f, 0.04f);   // fogo
  add_light(0, vv(-1.1f, 0.875f, 2.4f), vv(0.04f, 0, 0), vv(1.0f, 0.68f, 0.36f), 1.05f, 0.06f);          // lanternas
  add_light(0, vv(1.1f, 0.875f, 2.4f), vv(0.04f, 0, 0), vv(1.0f, 0.68f, 0.36f), 1.05f, 0.06f);
  add_light(0, vv(1.2f, 0.705f, 3.9f), vv(0.04f, 0, 0), vv(1.0f, 0.68f, 0.36f), 0.95f, 0.06f);
  add_light(0, vv(2.5f, 0.305f, 3.6f), vv(0.04f, 0, 0), vv(1.0f, 0.68f, 0.36f), 0.7f, 0.06f);
  add_light(0, vv(-2.2f, 0.62f, 4.8f), vv(0.012f, 0, 0), vv(1.0f, 0.62f, 0.3f), 0.06f, 0.01f);           // velas do consolo
  add_light(0, vv(-1.0f, 0.62f, 4.8f), vv(0.012f, 0, 0), vv(1.0f, 0.62f, 0.3f), 0.06f, 0.01f);
  add_light(0, vv(1.58f, -0.41f, 3.42f), vv(0.012f, 0, 0), vv(1.0f, 0.62f, 0.3f), 0.08f, 0.01f);         // vela da mesa-barril
  add_light(0, vv(-3.08f, 0.72f, 3.3f), vv(0.05f, 0, 0), vv(1.0f, 0.52f, 0.2f), 0.42f, 0.14f);           // tocha
  add_light(0, vv(-0.3f, -0.2f, 1.27f), vv(0.015f, 0, 0), vv(1.0f, 0.62f, 0.3f), 0.18f, 0.02f);          // vela da mesa do jogo
  MOON_DIR = nrm(vv(0.42f, 0.78f, 0.5f));
  MOON_COL = vv(0.42f, 0.52f, 0.95f);
}

typedef struct { uint32_t s; } Rng;
static inline float rnd(Rng *r) { r->s ^= r->s << 13; r->s ^= r->s >> 17; r->s ^= r->s << 5; return (r->s >> 8) * (1.0f / 16777216.0f); }

// luz da lua entrando pelas janelas (raios paralelos, recortados pelo caixilho)
static float moon_vis(V P) {
  if (MOON_DIR.z <= 0) return 0;
  float t5 = (BACK_Z - P.z) / MOON_DIR.z;
  if (t5 <= 0) return 0;
  V q = add(P, scl(MOON_DIR, t5));
  int w = window_at(q.x, q.y);
  if (w < 0) return 0;
  float tg = (GLASS_Z - P.z) / MOON_DIR.z;
  V g = add(P, scl(MOON_DIR, tg));
  const Win *W = &WINS[w];
  if (g.x < W->x0 || g.x > W->x1 || g.y < W->y0 || g.y > W->y1) return 0;
  float a = tex_alpha_nearest(W->tex, (g.x - W->x0) / (W->x1 - W->x0), (W->y1 - g.y) / (W->y1 - W->y0));
  if (a < 0.45f || a > 0.8f) return 0;
  Hit hh;
  // obstáculos entre o ponto e a parede (sem contar a própria sala)
  V inv = vv(1.0f / (fabsf(MOON_DIR.x) > 1e-9f ? MOON_DIR.x : 1e-9f), 1.0f / MOON_DIR.y, 1.0f / MOON_DIR.z);
  for (int gi = 0; gi < NG; gi++) {
    float tn;
    if (!slab(P, inv, GR[gi].bmin, GR[gi].bmax, t5, &tn)) continue;
    for (int i = GR[gi].a; i < GR[gi].b; i++) {
      const Prim *p = &PR[i];
      if (!slab(P, inv, p->bmin, p->bmax, t5, &tn)) continue;
      int r = p->type == P_BOX ? hit_box(p, P, MOON_DIR, inv, t5, &hh) : p->type == P_CYL ? hit_cyl(p, P, MOON_DIR, t5, &hh) : hit_zquad(p, P, MOON_DIR, t5, &hh);
      if (r) return 0;
    }
  }
  if (P.y + MOON_DIR.y * t5 > CEIL_Y) return 0;
  return 1;
}

static V fire_bounce(V P) {
  V f = vv(-1.6f, -0.7f, 4.6f);
  V d = sub(P, f);
  float k = 0.11f / (1 + dot(d, d) * 0.9f);
  return scl(vv(1.0f, 0.5f, 0.22f), k);
}

static const V AMB = { 0.03f, 0.024f, 0.021f };

static V radiance(V o, V d, Rng *rg, int si, int ns, float j1, float j2, float *depth) {
  Hit h;
  if (!trace(o, d, 1e9f, &h, 0)) { *depth = 1e9f; return vv(0, 0, 0); }
  *depth = h.t;
  V P = add(o, scl(d, h.t));
  Surf s;
  shade_surface(&h, P, d, &s);
  V col = s.emit;
  if (s.alb.x + s.alb.y + s.alb.z <= 0) return col;
  V N = s.n;
  V Pe = add(P, scl(h.n, 2e-3f));
  V view = scl(d, -1);
  // amostragem estratificada das luzes: (si/ns) desloca a amostra dentro da área
  float su = fractf(((si % 3) + j1) / 3.0f + rnd(rg) * 0.0f), sv_ = fractf(((si / 3) % 3 + j2) / 3.0f);
  V diff = vv(0, 0, 0), spec = vv(0, 0, 0);
  for (int li = 0; li < NL; li++) {
    const Light *L = &LT[li];
    V lp = L->p;
    if (L->kind == 1) lp = add(lp, vv((su * 2 - 1) * L->ext.x, (sv_ * 2 - 1) * L->ext.y, (rnd(rg) * 2 - 1) * L->ext.z));
    else {
      float a = su * 2 * PI, z = sv_ * 2 - 1, rr = sqrtf(maxf(0, 1 - z * z));
      lp = add(lp, scl(vv(rr * cosf(a), z, rr * sinf(a)), L->ext.x));
    }
    V Lv = sub(lp, Pe);
    float d2 = dot(Lv, Lv), dist = sqrtf(d2);
    V Ld = scl(Lv, 1.0f / dist);
    float ndl = dot(N, Ld);
    if (ndl <= 0 || dot(h.n, Ld) <= -0.05f) continue;
    float E = L->I / (d2 + L->soft);
    if (E * ndl < 0.0015f) continue;
    Hit sh;
    if (trace(Pe, Ld, dist - L->ext.x * 1.05f - 0.01f, &sh, 1)) continue;
    V lc = scl(L->col, E);
    diff = add(diff, scl(lc, ndl));
    if (s.spec > 0) {
      V H = nrm(add(Ld, view));
      float sp = powf(maxf(0, dot(N, H)), s.shin) * (s.shin + 8) / (8 * PI);
      float fres = 0.6f + 0.4f * powf(1 - maxf(0, dot(view, N)), 5);
      spec = add(spec, scl(lc, sp * s.spec * ndl * fres));
    }
  }
  // lua
  {
    float ndl = dot(N, MOON_DIR);
    if (ndl > 0 && moon_vis(Pe)) {
      diff = add(diff, scl(MOON_COL, 0.55f * ndl));
      V H = nrm(add(MOON_DIR, view));
      spec = add(spec, scl(MOON_COL, 0.55f * s.spec * ndl * powf(maxf(0, dot(N, H)), s.shin) * (s.shin + 8) / (8 * PI)));
    }
  }
  // luz do céu entrando difusa pelas janelas
  for (int w = 0; w < 2; w++) {
    const Win *W = &WINS[w];
    V wp = vv(mixf(W->x0 + 0.05f, W->x1 - 0.05f, su), mixf(W->y0 + 0.05f, W->y1 - 0.15f, sv_), BACK_Z - 0.01f);
    V Lv = sub(wp, Pe); float d2 = dot(Lv, Lv), dist = sqrtf(d2); V Ld = scl(Lv, 1 / dist);
    float ndl = dot(N, Ld), cw = -Ld.z;
    if (ndl <= 0 || cw <= 0) continue;
    float E = 0.09f * cw / (d2 + 0.3f);
    if (E * ndl < 0.001f) continue;
    Hit sh;
    if (trace(Pe, Ld, dist - 0.03f, &sh, 1)) continue;
    diff = add(diff, scl(vv(0.45f, 0.42f, 0.7f), E * ndl));
  }
  // ambiente + rebatimento do fogo, com oclusão
  float occ = 0;
  int nao = 2;
  for (int a = 0; a < nao; a++) {
    float r1 = rnd(rg), r2 = rnd(rg);
    float ph = 2 * PI * r1, rr = sqrtf(r2);
    V T = fabsf(N.y) < 0.9f ? nrm(cross(N, vv(0, 1, 0))) : vv(1, 0, 0);
    V B = cross(N, T);
    V dir = add(add(scl(T, rr * cosf(ph)), scl(B, rr * sinf(ph))), scl(N, sqrtf(maxf(0, 1 - r2))));
    Hit ah;
    if (trace(Pe, dir, 0.55f, &ah, 0)) occ += 1 - ah.t / 0.55f;
  }
  float ao = 1 - occ / nao;
  ao *= 1 - 0.6f * s.cav;
  V amb = scl(add(AMB, fire_bounce(P)), ao);
  diff = add(diff, amb);
  col = add(col, add(mulv(s.alb, diff), spec));
  return col;
}

int main(int argc, char **argv) {
  if (argc < 9) { fprintf(stderr, "uso: %s texdir out.raw f spp_lado x0 x1 y0 y1\n", argv[0]); return 1; }
  const char *dir = argv[1];
  load_tex(T_SIGN, dir, "sign"); load_tex(T_SHIELD, dir, "shield");
  load_tex(T_BGREEN, dir, "banner_green"); load_tex(T_BRED, dir, "banner_red"); load_tex(T_BBLUE, dir, "banner_blue");
  load_tex(T_WMOON, dir, "window_moon"); load_tex(T_WIN, dir, "window");
  float f = atof(argv[3]); int S = atoi(argv[4]);
  float X0 = atof(argv[5]), X1 = atof(argv[6]), Y0 = atof(argv[7]), Y1 = atof(argv[8]);
  int W = (int)roundf((X1 - X0) * f), H = (int)roundf((Y1 - Y0) * f);
  build_scene(); build_lights();
  fprintf(stderr, "%d primitivas em %d grupos, %dx%d, %d amostras\n", NP, NG, W, H, S * S);
  float pitch = 14.0f * PI / 180.0f, cs = cosf(pitch), sn = sinf(pitch);
  float *img = malloc((size_t)W * H * 4 * sizeof(float));
  int done = 0;
  #pragma omp parallel for schedule(dynamic, 1)
  for (int py = 0; py < H; py++) {
    Rng rg = { ih(py * 9781 + 17) | 1 };
    for (int px = 0; px < W; px++) {
      V acc = vv(0, 0, 0); float dep = 0;
      float j1 = rnd(&rg), j2 = rnd(&rg); // rotação por pixel das amostras de luz
      for (int si = 0; si < S * S; si++) {
        float sx = (si % S + rnd(&rg)) / S, sy = (si / S + rnd(&rg)) / S;
        float xc = X0 + (px + sx) / f;
        float yc = -(Y0 + (py + sy) / f);
        V d = nrm(vv(xc, yc * cs - sn, yc * sn + cs));
        float dd;
        V c = radiance(vv(0, 0, 0), d, &rg, si, S * S, j1, j2, &dd);
        acc = add(acc, c); dep += dd;
      }
      acc = scl(acc, 1.0f / (S * S));
      size_t o = ((size_t)py * W + px) * 4;
      img[o] = acc.x; img[o + 1] = acc.y; img[o + 2] = acc.z; img[o + 3] = dep / (S * S);
    }
    #pragma omp atomic
    done++;
    if (omp_get_thread_num() == 0 && done % 64 == 0) fprintf(stderr, "\r%d/%d", done, H);
  }
  fprintf(stderr, "\n");
  FILE *fo = fopen(argv[2], "wb");
  int hdr[2] = { W, H }; fwrite(hdr, 4, 2, fo);
  fwrite(img, sizeof(float), (size_t)W * H * 4, fo);
  fclose(fo);
  return 0;
}
