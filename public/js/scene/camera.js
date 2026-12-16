// Câmera em primeira pessoa (olhos do jogador sentado à mesa).
// Unidades do mundo em metros: X à direita, Y para cima, Z para a frente.
// O olho fica na origem; o tampo da mesa está 42 cm abaixo dos olhos.

export const WORLD = {
  tableY: -0.42,
  tableHalfW: 0.75,
  tableNear: 0.25,
  tableFar: 1.35,
  floorY: -1.25,
  ceilY: 1.55,
  backZ: 5.0,
  sideX: 3.2,
};

export class Camera {
  constructor() {
    this.pitch = (14 * Math.PI) / 180;
    this.dx = 0; this.dy = 0; // deslocamento da cabeça (parallax)
    this.W = 480; this.H = 270;
  }

  resize(W, H, portrait) {
    this.W = W; this.H = H; this.portrait = portrait;
    this.f = portrait ? (W / 2) / 0.46 : Math.min((W / 2) / 0.72, (H / 2) / 0.62);
    this.cx = W / 2;
    this.cy = portrait ? H * 0.43 : H * 0.53;
    this.cos = Math.cos(this.pitch);
    this.sin = Math.sin(this.pitch);
    // Assentos laterais (2v2): ficam FORA da borda da mesa, perto das laterais da tela.
    // A largura da mesa se ajusta para terminar logo à frente desses jogadores.
    const z = portrait ? 1.12 : 1.0;
    const x = ((portrait ? 0.47 : 0.39) * W * 1.05) / this.f;
    this.sideSeat = { x, z };
    this.tableHalfW = Math.max(portrait ? 0.34 : 0.4, Math.min(0.78, x - (portrait ? 0.16 : 0.2)));
    this.sideCardX = Math.min(0.4, this.tableHalfW - 0.13);
    // Dupla do fundo (visão do espectador com quatro jogadores): lado a lado, do outro lado da mesa.
    this.farPairX = portrait ? 0.27 : Math.max(0.36, Math.min(0.52, this.tableHalfW * 0.76));
  }

  /** Mundo → tela (pixels de baixa resolução). */
  project(X, Y, Z, offset = true) {
    if (offset) { X -= this.dx; Y -= this.dy; }
    const yc = Y * this.cos + Z * this.sin;
    const zc = -Y * this.sin + Z * this.cos;
    const s = this.f / zc;
    return { x: this.cx + X * s, y: this.cy - yc * s, z: zc, s };
  }

  /** Direção do raio (mundo) que passa pelo pixel. */
  ray(px, py) {
    const xc = (px - this.cx) / this.f;
    const yc = -(py - this.cy) / this.f;
    const zc = 1;
    return [xc, yc * this.cos - zc * this.sin, yc * this.sin + zc * this.cos];
  }

  /** Deslocamento de tela de um plano à profundidade Z (parallax da cabeça). */
  shiftFor(Z) {
    return { x: (-this.f * this.dx) / Z, y: (this.f * this.dy) / Z };
  }

  /** Intersecção do raio do pixel com o plano horizontal Y = y0. */
  rayToPlaneY(px, py, y0) {
    const d = this.ray(px, py);
    if (d[1] >= -1e-6 && y0 < 0) return null;
    const t = y0 / d[1];
    if (t <= 0) return null;
    return { x: d[0] * t, z: d[2] * t, t };
  }
}
