// Filtro de Kuwahara anisotrópico com pesos polinomiais (Kyprianidis et al., 2010).
// Tira o "pixelado" das artes dos personagens: suaviza os degraus ao longo dos contornos
// e o ruído dentro das áreas, mas preserva as bordas (vira um acabamento de pintura).
//
// Compilar: gcc -O3 -march=native -ffast-math -fopenmp kuwahara.c -o kuwahara -lm
// Uso: kuwahara <entrada.rgb> <saida.rgb> <largura> <altura> <raio> <nitidez_q> [sigma_tensor]
// Arquivos .rgb: float32 RGB intercalado, valores 0..1.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define N 8
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }

static void gauss_blur(float *img, int w, int h, int ch, float sigma) {
  int r = (int)ceilf(sigma * 3);
  float *k = malloc(sizeof(float) * (2 * r + 1)), s = 0;
  for (int i = -r; i <= r; i++) { k[i + r] = expf(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (int i = 0; i <= 2 * r; i++) k[i] /= s;
  float *tmp = malloc(sizeof(float) * w * h * ch);
  #pragma omp parallel for
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++)
      for (int c = 0; c < ch; c++) {
        float acc = 0;
        for (int i = -r; i <= r; i++) { int xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; acc += k[i + r] * img[(y * w + xx) * ch + c]; }
        tmp[(y * w + x) * ch + c] = acc;
      }
  #pragma omp parallel for
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++)
      for (int c = 0; c < ch; c++) {
        float acc = 0;
        for (int i = -r; i <= r; i++) { int yy = y + i; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy; acc += k[i + r] * tmp[(yy * w + x) * ch + c]; }
        img[(y * w + x) * ch + c] = acc;
      }
  free(tmp); free(k);
}

int main(int argc, char **argv) {
  if (argc < 7) { fprintf(stderr, "uso: %s in.rgb out.rgb w h raio q [sigma]\n", argv[0]); return 1; }
  int w = atoi(argv[3]), h = atoi(argv[4]);
  float radius = atof(argv[5]), q = atof(argv[6]);
  float sig = argc > 7 ? atof(argv[7]) : 2.0f;
  size_t n = (size_t)w * h;
  float *src = malloc(n * 3 * sizeof(float)), *dst = malloc(n * 3 * sizeof(float));
  FILE *f = fopen(argv[1], "rb");
  if (!f || fread(src, sizeof(float), n * 3, f) != n * 3) { fprintf(stderr, "erro lendo\n"); return 1; }
  fclose(f);
  // tensor de estrutura (Sobel somado nos canais), suavizado
  float *st = malloc(n * 3 * sizeof(float));
  #pragma omp parallel for
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) {
      float E = 0, F = 0, G = 0;
      int xm = x > 0 ? x - 1 : 0, xp = x < w - 1 ? x + 1 : x, ym = y > 0 ? y - 1 : 0, yp = y < h - 1 ? y + 1 : y;
      for (int c = 0; c < 3; c++) {
        #define P(xx, yy) src[((size_t)(yy) * w + (xx)) * 3 + c]
        float gx = (-P(xm, ym) - 2 * P(xm, y) - P(xm, yp) + P(xp, ym) + 2 * P(xp, y) + P(xp, yp)) / 4;
        float gy = (-P(xm, ym) - 2 * P(x, ym) - P(xp, ym) + P(xm, yp) + 2 * P(x, yp) + P(xp, yp)) / 4;
        E += gx * gx; F += gx * gy; G += gy * gy;
      }
      st[((size_t)y * w + x) * 3] = E; st[((size_t)y * w + x) * 3 + 1] = F; st[((size_t)y * w + x) * 3 + 2] = G;
    }
  gauss_blur(st, w, h, 3, sig);
  const float alpha = 1.0f;
  const float zeta = 2.0f / radius;
  const float sinPI = sinf((float)M_PI / N), cosPI = cosf((float)M_PI / N);
  const float eta = (zeta + cosPI) / (sinPI * sinPI);
  #pragma omp parallel for schedule(dynamic, 4)
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      size_t o = (size_t)y * w + x;
      float E = st[o * 3], F = st[o * 3 + 1], G = st[o * 3 + 2];
      float disc = sqrtf((E - G) * (E - G) + 4 * F * F);
      float l1 = 0.5f * (E + G + disc), l2 = 0.5f * (E + G - disc);
      float tx = l1 - E, ty = -F;
      float tl = sqrtf(tx * tx + ty * ty);
      if (tl > 0) { tx /= tl; ty /= tl; } else { tx = 0; ty = 1; }
      float phi = -atan2f(ty, tx);
      float A = (l1 + l2 > 0) ? (l1 - l2) / (l1 + l2) : 0;
      float a = radius * clampf((alpha + A) / alpha, 0.1f, 2.0f);
      float b = radius * clampf(alpha / (alpha + A), 0.1f, 2.0f);
      float cp = cosf(phi), sp = sinf(phi);
      // SR = diag(0.5/a, 0.5/b) * R(phi)
      float s00 = 0.5f / a * cp, s01 = -0.5f / a * sp, s10 = 0.5f / b * sp, s11 = 0.5f / b * cp;
      int mx = (int)sqrtf(a * a * cp * cp + b * b * sp * sp);
      int my = (int)sqrtf(a * a * sp * sp + b * b * cp * cp);
      float m[N][3] = {{0}}, s[N][3] = {{0}}, ws[N] = {0};
      for (int j = -my; j <= my; j++) {
        for (int i = -mx; i <= mx; i++) {
          float vx = s00 * i + s01 * j, vy = s10 * i + s11 * j;
          if (vx * vx + vy * vy > 0.25f) continue;
          int xx = x + i, yy = y + j;
          xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy;
          const float *c = &src[((size_t)yy * w + xx) * 3];
          vx *= 2; vy *= 2;
          float wk[N], sum = 0, z;
          float vxx = zeta - eta * vx * vx, vyy = zeta - eta * vy * vy;
          z = fmaxf(0, vy + vxx); wk[0] = z * z;
          z = fmaxf(0, -vx + vyy); wk[2] = z * z;
          z = fmaxf(0, -vy + vxx); wk[4] = z * z;
          z = fmaxf(0, vx + vyy); wk[6] = z * z;
          float ux = 0.70710678f * (vx - vy), uy = 0.70710678f * (vx + vy);
          vxx = zeta - eta * ux * ux; vyy = zeta - eta * uy * uy;
          z = fmaxf(0, uy + vxx); wk[1] = z * z;
          z = fmaxf(0, -ux + vyy); wk[3] = z * z;
          z = fmaxf(0, -uy + vxx); wk[5] = z * z;
          z = fmaxf(0, ux + vyy); wk[7] = z * z;
          for (int k = 0; k < N; k++) sum += wk[k];
          float g = expf(-3.125f * (vx * vx + vy * vy)) / (sum > 0 ? sum : 1);
          for (int k = 0; k < N; k++) {
            float wkg = wk[k] * g;
            ws[k] += wkg;
            for (int cc = 0; cc < 3; cc++) { m[k][cc] += c[cc] * wkg; s[k][cc] += c[cc] * c[cc] * wkg; }
          }
        }
      }
      float out[3] = {0, 0, 0}, wsum = 0;
      for (int k = 0; k < N; k++) {
        if (ws[k] <= 0) continue;
        float sig2 = 0;
        for (int cc = 0; cc < 3; cc++) {
          m[k][cc] /= ws[k];
          s[k][cc] = fabsf(s[k][cc] / ws[k] - m[k][cc] * m[k][cc]);
          sig2 += s[k][cc];
        }
        float wq = 1.0f / (1.0f + powf(255.0f * sig2, 0.5f * q));
        for (int cc = 0; cc < 3; cc++) out[cc] += m[k][cc] * wq;
        wsum += wq;
      }
      for (int cc = 0; cc < 3; cc++) dst[o * 3 + cc] = wsum > 0 ? out[cc] / wsum : src[o * 3 + cc];
    }
  }
  f = fopen(argv[2], "wb");
  fwrite(dst, sizeof(float), n * 3, f);
  fclose(f);
  return 0;
}
