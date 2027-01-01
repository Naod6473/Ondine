// L'échelle commune (src/styles/design-tokens.css) : pas de taille de texte, de
// graisse ni d'arrondi en dur dans les feuilles de l'interface.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

/** Des dessins plus que de l'interface : ils gardent leurs propres mesures. */
const DRAWN = new Set(["design-tokens.css", "games.css", "screensaver.css", "mirror.css"]);

for (const file of readdirSync("src/styles", { withFileTypes: true }).map((e) => e.name).filter((f) => f.endsWith(".css") && !DRAWN.has(f))) {
  test(`échelle du design : ${file}`, () => {
    const lines = readFileSync(`src/styles/${file}`, "utf8").split("\n");
    const wrong = lines
      .map((text, i) => `${i + 1}: ${text.trim()}`)
      .filter((l) => /\bfont-size: *[\d.]+px|\bfont: *(\d+ +)?[\d.]+px|\bborder-radius: *[^;]*\b[1-9][\d.]*px|\bfont-weight: *(500|[789]00|\d\d[1-9]\d?)\b|text-transform: *uppercase/.test(l))
      .filter((l) => !/clamp\(|calc\(/.test(l));
    // « ::first-letter » : une majuscule en tête de phrase, pas un titre en capitales.
    const allowed = file === "home.css" ? 1 : 0;
    assert.equal(wrong.length > allowed ? wrong.join("\n") : "", "");
  });
}
