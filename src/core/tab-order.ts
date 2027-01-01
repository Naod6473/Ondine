// L'ordre des onglets choisi par l'utilisateur (réglage `island.tabOrder`).
//
// Le réglage est une liste d'ids de modules. Un module qui n'y est pas (nouveau
// module, ou réglage jamais touché) garde sa place d'origine, après ceux qui
// y sont : ajouter un module ne bouscule jamais l'ordre déjà choisi.
// Sauf LEAD_TABS (l'Accueil, 1.2.3) : absent de la liste, il se met en tête ;
// une fois glissé ailleurs, il est dans la liste et garde la place choisie.

/** Les onglets qui se mettent en tête tant qu'on ne les a pas rangés soi-même. */
export const LEAD_TABS: readonly string[] = ["home"];

export function applyTabOrder<T>(items: T[], idOf: (item: T) => string, order: string[]): T[] {
  const lead = order.length ? LEAD_TABS.filter((id) => !order.includes(id)) : [];
  if (lead.length) order = [...lead, ...order];
  const rank = new Map(order.map((id, i) => [id, i]));
  return items
    .map((item, i) => ({ item, i, r: rank.get(idOf(item)) }))
    .sort((a, b) => {
      if (a.r !== undefined && b.r !== undefined) return a.r - b.r;
      if (a.r !== undefined) return -1;
      if (b.r !== undefined) return 1;
      return a.i - b.i;
    })
    .map((x) => x.item);
}

/**
 * Le nouvel ordre complet après avoir déplacé des onglets : `visible` est
 * l'ordre affiché (modules actifs), `all` tous les modules connus. Les modules
 * désactivés gardent leur rang relatif, pour retrouver leur place s'ils
 * reviennent.
 */
export function mergeOrder(visible: string[], all: string[]): string[] {
  const shown = new Set(visible);
  const out: string[] = [];
  let v = 0;
  for (const id of all) {
    // Chaque place occupée par un onglet visible reçoit le suivant dans le nouvel ordre.
    out.push(shown.has(id) ? visible[v++] : id);
  }
  // Par sécurité : un id visible absent de `all` est ajouté à la fin.
  for (; v < visible.length; v++) if (!out.includes(visible[v])) out.push(visible[v]);
  return out;
}

// ── La rangée courte (réglage `island.rowTabs`) ──────────────────────────────
//
// La rangée montre les premiers onglets de l'ordre choisi ; les autres sont
// dans « Tous les onglets » (src/island/all-tabs.ts). 0 = tous dans la rangée.

/** Le nombre d'onglets de la rangée courte, au départ. */
export const ROW_TABS = 7;

/** Les onglets mis en tête de la rangée courte tant que rien n'a été rangé. */
const ROW_START: readonly string[] = ["home", "askclaude", "shelf", "clipboard", "notes", "media", "controls"];

/** L'ordre à appliquer : celui de l'utilisateur, sinon celui de départ de la rangée courte. */
export function savedOrder(island: { tabOrder?: string[]; rowTabs?: number }): string[] {
  const order = island.tabOrder ?? [];
  return order.length || !island.rowTabs ? order : [...ROW_START];
}

/** Les onglets de la rangée : les premiers, plus celui qu'on vient d'ouvrir depuis « Tous les onglets ». */
export function rowIds(ids: string[], rowTabs: number, extra: string | null = null): string[] {
  if (!rowTabs || rowTabs >= ids.length) return ids;
  const row = ids.slice(0, rowTabs);
  return extra && ids.includes(extra) && !row.includes(extra) ? [...row, extra] : row;
}

/** Garder un onglet dans la rangée (à la place `at`, sinon au bout) ou l'en retirer : le nouvel ordre et la nouvelle taille. */
export function pinTab(ids: string[], rowTabs: number, id: string, keep: boolean, at?: number): { ids: string[]; rowTabs: number } {
  const row = ids.slice(0, rowTabs).filter((x) => x !== id);
  const rest = ids.slice(rowTabs).filter((x) => x !== id);
  if (keep) row.splice(at ?? row.length, 0, id);
  else if (row.length) rest.unshift(id);
  else row.push(id); // la rangée garde toujours un onglet
  return { ids: [...row, ...rest], rowTabs: row.length };
}
