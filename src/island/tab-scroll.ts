// La rangée d'onglets défile quand ils sont trop nombreux (dès 19 onglets, les
// derniers et les boutons ⚙ ▴ sortaient de l'île) :
//   - la molette, sur la rangée, la fait glisser de côté ;
//   - un fondu sur le bord dit qu'il y a encore des onglets par là ;
//   - l'onglet ouvert est toujours ramené en vue, avec un bout de ses voisins.
// Les boutons ⚙ et ▴ sont hors de la rangée (.tab-tools) : toujours visibles.

import { reducedMotion } from "./tab-pill";

/** Ce qu'on laisse voir des voisins de l'onglet ramené en vue (px). */
export const PEEK = 30;

/** Le défilement qui montre [left, left + width] avec ses voisins. */
export function revealScroll(scroll: number, view: number, total: number, left: number, width: number, peek = PEEK): number {
  let want = scroll;
  if (left - peek < want) want = left - peek;
  else if (left + width + peek > want + view) want = left + width + peek - view;
  return Math.max(0, Math.min(Math.max(0, total - view), want));
}

export class TabScroll {
  private target: HTMLElement | null = null;
  private readonly observer: ResizeObserver;

  constructor(private readonly strip: HTMLElement) {
    strip.addEventListener("scroll", () => this.edges(), { passive: true });
    strip.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey || strip.scrollWidth <= strip.clientWidth + 1) return;
        // Un pavé tactile défile déjà de côté tout seul.
        if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        e.preventDefault();
        strip.scrollLeft += e.deltaMode === 1 ? e.deltaY * 24 : e.deltaY;
      },
      { passive: false },
    );
    // Le nom de l'onglet ouvert s'étire pendant que la rangée glisse : on
    // vise de nouveau quand il a sa vraie largeur.
    strip.addEventListener("transitionend", (e) => {
      if (e.propertyName === "max-width" && this.target?.contains(e.target as Node)) this.reveal(this.target);
    });
    this.observer = new ResizeObserver(() => this.edges());
    this.observer.observe(strip);
  }

  /** Ramène un onglet en vue (sans glisser à l'ouverture, ni si Windows réduit les animations). */
  reveal(tab: HTMLElement, smooth = true) {
    this.target = tab;
    const s = this.strip;
    const left = revealScroll(s.scrollLeft, s.clientWidth, s.scrollWidth, tab.offsetLeft, tab.offsetWidth);
    if (Math.abs(left - s.scrollLeft) > 1) s.scrollTo({ left, behavior: smooth && !reducedMotion() ? "smooth" : "instant" });
    this.edges();
  }

  stop() {
    this.observer.disconnect();
  }

  /** Le fondu des bords : seulement du côté où il reste des onglets. */
  private edges() {
    const s = this.strip;
    s.classList.toggle("more-left", s.scrollLeft > 2);
    s.classList.toggle("more-right", s.scrollLeft < s.scrollWidth - s.clientWidth - 2);
  }
}
