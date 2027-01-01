// « Tous les onglets » : la grille ouverte par le dernier bouton de la rangée
// courte (réglage island.rowTabs, src/core/tab-order.ts).
//   - un clic ouvre l'onglet ; il s'ajoute à la rangée le temps de s'en servir ;
//   - l'épingle (au survol ou au clavier) le garde dans la rangée, ou l'en retire ;
//   - glisser une case dans la rangée l'y pose à l'endroit voulu.

import { el } from "./dom";
import { icon, lineNamed } from "./icon";

/** L'id du bouton dans la rangée (aucun module ne porte ce nom). */
export const ALL_TABS = "all-tabs";
export const ALL_TABS_NAME = "Tous les onglets";

const DRAG_THRESHOLD = 6;

export interface AllTabsOptions {
  tabs: { id: string; name: string; icon: string; kept: boolean }[];
  /** La rangée d'onglets (où l'on peut lâcher une case). */
  strip: HTMLElement;
  open(id: string): void;
  /** Garder (à la place `at`, sinon au bout) ou retirer de la rangée. */
  keep(id: string, keep: boolean, at?: number): void;
}

export function mountAllTabs(host: HTMLElement, o: AllTabsOptions): () => void {
  let stopDrag = () => {};
  const grid = el("div", { class: "all-tabs", role: "list" });
  for (const t of o.tabs) {
    const label = t.kept ? "Retirer de la rangée" : "Garder dans la rangée";
    const open = el(
      "button",
      { class: "all-tab-open", "data-id": t.id, onclick: () => o.open(t.id) },
      el("span", { class: "all-tab-icon", "aria-hidden": "true" }, icon(t.icon)),
      el("span", { class: "all-tab-name" }, t.name),
    );
    const pin = el("button", { class: "all-tab-pin", title: label, "aria-label": label, "aria-pressed": String(t.kept), onclick: () => o.keep(t.id, !t.kept) }, lineNamed("push-pin"));
    const tile = el("div", { class: `all-tab${t.kept ? " kept" : ""}`, role: "listitem" }, open, pin);
    open.addEventListener("pointerdown", (e) => {
      if (e.button === 0) stopDrag = drag(e, tile, open, t.id, o);
    });
    grid.append(tile);
  }
  host.append(
    el(
      "div",
      { class: "all-tabs-box", "data-island-fit": "" },
      el("p", { class: "all-tabs-note muted" }, "Glissez une case dans la rangée pour l'y garder."),
      grid,
    ),
  );
  return () => stopDrag();
}

/** Glisser une case : une copie suit la souris, la rangée s'éclaire quand on peut la lâcher. */
function drag(start: PointerEvent, tile: HTMLElement, open: HTMLElement, id: string, o: AllTabsOptions): () => void {
  let ghost: HTMLElement | null = null;
  const over = (e: PointerEvent) => {
    const r = o.strip.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < DRAG_THRESHOLD) return;
      open.setPointerCapture(e.pointerId);
      ghost = tile.querySelector(".all-tab-icon")!.cloneNode(true) as HTMLElement;
      ghost.classList.add("all-tab-ghost");
      document.body.append(ghost);
      tile.classList.add("lifted");
    }
    ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%) scale(1.15)`;
    o.strip.classList.toggle("drop-here", over(e));
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", stop);
    o.strip.classList.remove("drop-here");
    tile.classList.remove("lifted");
    ghost?.remove();
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return;
    const moved = ghost !== null;
    stop();
    if (!moved) return;
    // Le « clic » qui suit le relâchement n'ouvre pas l'onglet.
    const swallow = (c: Event) => (c.stopPropagation(), c.preventDefault());
    open.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => open.removeEventListener("click", swallow, true), 0);
    if (!over(e)) return;
    const others = [...o.strip.querySelectorAll<HTMLElement>(":scope > .tab:not(.tab-more)")].filter((t) => t.dataset.id !== id);
    o.keep(id, true, others.filter((t) => t.getBoundingClientRect().left + t.offsetWidth / 2 < e.clientX).length);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", stop);
  return stop;
}
