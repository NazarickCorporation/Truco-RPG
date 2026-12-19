// Suavização ao longo do fluxo das bordas (convolução de integral de linha, LIC).
// Para cada pixel, segue a direção do contorno (tangente do tensor de estrutura) para os
// dois lados e faz a média gaussiana ao longo desse caminho: os degraus da pixel art
// viram traços contínuos, sem borrar através da borda. Vale também para o alfa (silhueta).
//
// Compilar: gcc -O3 -march=native -ffast-math -fopenmp flowsmooth.c -o flowsmooth -lm
// Uso: flowsmooth <entrada.rgba> <saida.rgba> <largura> <altura> <sigma_tensor> <sigma_fluxo>
// Arquivos .rgba: float32 RGBA intercalado (cor já estendida para o fundo), 0..1.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

static void blur3(float *img, int w, int h, float sigma) {
  int r = (int)ceilf(sigma * 3);
  float *k = malloc(sizeof(float) * (2 * r + 1)), s = 0;
  for (int i = -r; i <= r; i++) { k[i + r] = expf(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (int i = 0; i <= 2 * r; i++) k[i] /= s;
  float *tmp = malloc(sizeof(float) * w * h * 3);
  #pragma omp parallel for
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++)
      for (int c = 0; c < 3; c++) {
        float a = 0;
        for (int i = -r; i <= r; i++) { int xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; a += k[i + r] * img[(y * w + xx) * 3 + c]; }
        tmp[(y * w + x) * 3 + c] = a;
      }
  #pragma omp parallel for
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++)
      for (int c = 0; c < 3; c++) {
        float a = 0;
        for (int i = -r; i <= r; i++) { int yy = y + i; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy; a += k[i + r] * tmp[(yy * w + x) * 3 + c]; }
        img[(y * w + x) * 3 + c] = a;
      }
  free(tmp); free(k);
}

static int W, H;
static float *T;  // campo de tangentes (tx, ty) por pixel
static inline void tangent_at(float x, float y, float *tx, float *ty) {
  int xi = (int)(x + 0.5f), yi = (int)(y + 0.5f);
  xi = xi < 0 ? 0 : xi >= W ? W - 1 : xi; yi = yi < 0 ? 0 : yi >= H ? H - 1 : yi;
  *tx = T[(yi * W + xi) * 2]; *ty = T[(yi * W + xi) * 2 + 1];
}
static inline void sample(const float *img, float x, float y, float *o) {
  if (x < 0) x = 0; if (y < 0) y = 0; if (x > W - 1) x = W - 1; if (y > H - 1) y = H - 1;
  int x0 = (int)x, y0 = (int)y, x1 = x0 + 1 < W ? x0 + 1 : x0, y1 = y0 + 1 < H ? y0 + 1 : y0;
  float fx = x - x0, fy = y - y0;
  for (int c = 0; c < 4; c++) {
    float a = img[(y0 * W + x0) * 4 + c], b = img[(y0 * W + x1) * 4 + c];
    float d = img[(y1 * W + x0) * 4 + c], e = img[(y1 * W + x1) * 4 + c];
    o[c] = (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy;
  }
}

int main(int argc, char **argv) {
  if (argc < 7) { fprintf(stderr, "uso: %s in.rgba out.rgba w h sigma_tensor sigma_fluxo\n", argv[0]); return 1; }
  W = atoi(argv[3]); H = atoi(argv[4]);
  float st_sigma = atof(argv[5]), fs = atof(argv[6]);
  size_t n = (size_t)W * H;
  float *src = malloc(n * 4 * sizeof(float)), *dst = malloc(n * 4 * sizeof(float));
  FILE *f = fopen(argv[1], "rb");
  if (!f || fread(src, sizeof(float), n * 4, f) != n * 4) { fprintf(stderr, "erro lendo\n"); return 1; }
  fclose(f);
  // tensor de estrutura com cor e alfa (o contorno da silhueta também guia o fluxo)
  float *st = malloc(n * 3 * sizeof(float));
  #pragma omp parallel for
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      float E = 0, F = 0, G = 0;
      int xm = x > 0 ? x - 1 : 0, xp = x < W - 1 ? x + 1 : x, ym = y > 0 ? y - 1 : 0, yp = y < H - 1 ? y + 1 : y;
      for (int c = 0; c < 4; c++) {
        #define P(xx, yy) src[((size_t)(yy) * W + (xx)) * 4 + c]
        float gx = (-P(xm, ym) - 2 * P(xm, y) - P(xm, yp) + P(xp, ym) + 2 * P(xp, y) + P(xp, yp)) / 4;
        float gy = (-P(xm, ym) - 2 * P(x, ym) - P(xp, ym) + P(xm, yp) + 2 * P(x, yp) + P(xp, yp)) / 4;
        float wc = c == 3 ? 2.0f : 1.0f;
        E += wc * gx * gx; F += wc * gx * gy; G += wc * gy * gy;
      }
      st[((size_t)y * W + x) * 3] = E; st[((size_t)y * W + x) * 3 + 1] = F; st[((size_t)y * W + x) * 3 + 2] = G;
    }
  blur3(st, W, H, st_sigma);
  T = malloc(n * 2 * sizeof(float));
  float *strength = malloc(n * sizeof(float));
  #pragma omp parallel for
  for (size_t o = 0; o < n; o++) {
    float E = st[o * 3], F = st[o * 3 + 1], G = st[o * 3 + 2];
    float disc = sqrtf((E - G) * (E - G) + 4 * F * F);
    float l1 = 0.5f * (E + G + disc), l2 = 0.5f * (E + G - disc);
    float tx = l1 - E, ty = -F, tl = sqrtf(tx * tx + ty * ty);
    if (tl > 1e-12f) { tx /= tl; ty /= tl; } else { tx = 1; ty = 0; }
    T[o * 2] = tx; T[o * 2 + 1] = ty;
    strength[o] = (l1 + l2) > 1e-9f ? (l1 - l2) / (l1 + l2) : 0;  // 1 = borda bem definida
  }
  int L = (int)ceilf(fs * 2.0f);
  #pragma omp parallel for schedule(dynamic, 8)
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      size_t o = (size_t)y * W + x;
      float acc[4], wsum = 1.0f, s[4];
      for (int c = 0; c < 4; c++) acc[c] = src[o * 4 + c];
      // só onde há uma direção clara; em áreas lisas o filtro anterior já basta
      float A = strength[o];
      float sig = fs * (0.35f + 0.65f * A);
      for (int dir = -1; dir <= 1; dir += 2) {
        float px = x, py = y;
        float vx = T[o * 2] * dir, vy = T[o * 2 + 1] * dir;
        for (int k = 1; k <= L; k++) {
          float tx, ty;
          tangent_at(px, py, &tx, &ty);
          if (tx * vx + ty * vy < 0) { tx = -tx; ty = -ty; }
          px += tx; py += ty;
          if (px < 0 || py < 0 || px > W - 1 || py > H - 1) break;
          vx = tx; vy = ty;
          float wk = expf(-(k * k) / (2 * sig * sig));
          sample(src, px, py, s);
          for (int c = 0; c < 4; c++) acc[c] += s[c] * wk;
          wsum += wk;
        }
      }
      for (int c = 0; c < 4; c++) dst[o * 4 + c] = acc[c] / wsum;
    }
  }
  f = fopen(argv[2], "wb");
  fwrite(dst, sizeof(float), n * 4, f);
  fclose(f);
  return 0;
}
