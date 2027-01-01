/**
 * Le plafond en équilibré. Au-dessus de 60 exprès : sur un écran à 60 Hz, une
 * image arrivée un peu tôt ne doit jamais être sautée. À 120 Hz, une sur deux
 * (60/s) ; à 144 Hz, une sur deux (72/s) ; à 240 Hz, une sur trois (80/s).
 */
export const CALM_FPS = 85;

/** Limite le dessin selon le temps écoulé, indépendamment des écrans 60/120/144 Hz. */
export class FrameBudget {
  private last = Number.NEGATIVE_INFINITY;
  due(now: number, fps: number): boolean {
    if (now - this.last + 0.01 < 1000 / fps) return false;
    this.last = now;
    return true;
  }
  reset() { this.last = Number.NEGATIVE_INFINITY; }
}
