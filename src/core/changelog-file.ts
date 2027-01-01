// Le texte de CHANGELOG.md, chargé seulement quand on en a besoin (« Quoi de
// neuf », éclosion après une mise à jour) : 84 Ko qui n'ont rien à faire en
// mémoire à chaque démarrage. Le fichier est dans l'appli : rien n'est téléchargé.

/** Le texte du fichier, ou "" s'il ne se charge pas (on montre alors la phrase générale). */
export function loadChangelog(): Promise<string> {
  return import("../../CHANGELOG.md?raw").then((m) => m.default, () => "");
}
