import { test } from "node:test";
import assert from "node:assert/strict";
import { PEEK, revealScroll } from "../../src/island/tab-scroll";
import { CALM_FPS, FrameBudget } from "../../src/core/frame-budget";
import { pinTab, rowIds, savedOrder } from "../../src/core/tab-order";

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

test("rangée courte : les premiers, l'onglet de passage au bout, 0 = tous", () => {
  const ids = ["a", "b", "c", "d"];
  assert.deepEqual(rowIds(ids, 0), ids);
  assert.deepEqual(rowIds(ids, 2), ["a", "b"]);
  assert.deepEqual(rowIds(ids, 2, "d"), ["a", "b", "d"]);
  assert.deepEqual(rowIds(ids, 2, "a"), ["a", "b"]);
  assert.deepEqual(rowIds(ids, 9, "d"), ids);
});

test("garder ou retirer un onglet ne perd personne, et la rangée garde au moins un onglet", () => {
  const ids = ["a", "b", "c", "d"];
  assert.deepEqual(pinTab(ids, 2, "d", true), { ids: ["a", "b", "d", "c"], rowTabs: 3 });
  assert.deepEqual(pinTab(ids, 2, "d", true, 0), { ids: ["d", "a", "b", "c"], rowTabs: 3 });
  assert.deepEqual(pinTab(ids, 2, "a", false), { ids: ["b", "a", "c", "d"], rowTabs: 1 });
  assert.deepEqual(pinTab(ids, 1, "a", false), { ids, rowTabs: 1 });
});

test("l'ordre de départ de la rangée courte laisse la place à celui de l'utilisateur", () => {
  assert.equal(savedOrder({ tabOrder: [], rowTabs: 7 }).length, 7);
  assert.deepEqual(savedOrder({ tabOrder: [], rowTabs: 0 }), []);
  assert.deepEqual(savedOrder({ tabOrder: ["notes"], rowTabs: 7 }), ["notes"]);
});
