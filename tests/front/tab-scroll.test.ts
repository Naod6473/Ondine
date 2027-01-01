import { test } from "node:test";
import assert from "node:assert/strict";
import { PEEK, revealScroll } from "../../src/island/tab-scroll";
import { CALM_FPS, FrameBudget } from "../../src/core/frame-budget";

test("un onglet déjà visible ne fait pas défiler la rangée", () => {
  assert.equal(revealScroll(0, 400, 600, 100, 80), 0);
  assert.equal(revealScroll(50, 400, 600, 200, 80), 50);
});

test("un onglet caché revient en vue avec un bout de ses voisins", () => {
  assert.equal(revealScroll(0, 400, 900, 500, 80), 500 + 80 + PEEK - 400);
  assert.equal(revealScroll(300, 400, 900, 200, 80), 200 - PEEK);
});

test("jamais au-delà des bouts, ni quand tout tient", () => {
  assert.equal(revealScroll(0, 400, 600, 520, 80), 200);
  assert.equal(revealScroll(120, 400, 600, 0, 40), 0);
  assert.equal(revealScroll(0, 700, 600, 560, 40), 0);
});

test("en équilibré : aucune image sautée à 60 Hz (même en avance), moins de dessins à 120, 144 et 240 Hz", () => {
  const draws = (hz: number, jitter: number) => {
    const b = new FrameBudget();
    let n = 0;
    for (let i = 0; i < hz * 5; i++) if (b.due((i * 1000) / hz + (i % 2 ? -jitter : jitter), CALM_FPS)) n++;
    return n / 5;
  };
  assert.equal(draws(60, 2), 60);
  assert.equal(draws(120, 0), 60);
  assert.equal(draws(144, 0), 72);
  assert.ok(draws(240, 0) <= 80);
});
