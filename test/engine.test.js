import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestCheckout, checkoutOptions, isPossibleVisit, maxDartsAtDouble } from '../js/checkout.js';
import {
  createGame, addVisit, undo, replay, classifyScore, cricketHitsPossible,
  average, checkoutRate, playerStats, CLOCK_TARGETS,
} from '../js/engine.js';

const A = { id: 'a', name: 'Anna' };
const B = { id: 'b', name: 'Ben' };
const play = (game, ...visits) => visits.reduce((g, v) => addVisit(g, v), game);
const s = (score, extra) => ({ score, ...extra });
const value = (d) => (d === 'Bull' ? 50 : d[0] === 'T' ? d.slice(1) * 3 : d[0] === 'D' ? d.slice(1) * 2 : +d);

test('Checkout-Vorschläge ergeben die Restpunktzahl und enden auf Doppel', () => {
  for (let rest = 1; rest <= 180; rest++) {
    const route = suggestCheckout(rest);
    assert.equal(Boolean(route), checkoutOptions(rest).length > 0, `Rest ${rest}`);
    if (!route) continue;
    assert.equal(route.reduce((sum, d) => sum + value(d), 0), rest, `Rest ${rest}`);
    assert.match(route.at(-1), /^(D([1-9]|1\d|20)|Bull)$/);
    for (const d of route) assert.match(d, /^([TD]?([1-9]|1\d|20)|Bull)$/);
  }
});

test('nicht auszumachende Reste und unmögliche Aufnahmen', () => {
  const bogey = [];
  for (let r = 2; r <= 170; r++) if (!checkoutOptions(r).length) bogey.push(r);
  assert.deepEqual(bogey, [159, 162, 163, 165, 166, 168, 169]);
  const impossible = [];
  for (let n = 0; n <= 181; n++) if (!isPossibleVisit(n)) impossible.push(n);
  assert.deepEqual(impossible, [163, 166, 169, 172, 173, 175, 176, 178, 179, 181]);
});

test('Darts auf Doppel', () => {
  assert.deepEqual(checkoutOptions(40).map((o) => [o.darts, o.maxDoubles]), [[1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(checkoutOptions(170).map((o) => [o.darts, o.maxDoubles]), [[3, 1]]);
  assert.deepEqual(checkoutOptions(100).map((o) => [o.darts, o.maxDoubles]), [[2, 1], [3, 2]]);
  assert.equal(maxDartsAtDouble(40, 'open', 0), 3);
  assert.equal(maxDartsAtDouble(501, 'open', 60), 0);
  assert.equal(maxDartsAtDouble(170, 'open', 120), 1); // Bull-Versuch verfehlt
  assert.equal(maxDartsAtDouble(170, 'open', 60), 0);
  assert.equal(maxDartsAtDouble(32, 'bust'), 3);
  assert.equal(maxDartsAtDouble(182, 'bust'), -1);
});

test('Einordnung der Summe', () => {
  assert.equal(classifyScore(100, 60), 'score');
  assert.equal(classifyScore(40, 40), 'finish');
  assert.equal(classifyScore(40, 39), 'bust');
  assert.equal(classifyScore(40, 41), 'bust');
  assert.equal(classifyScore(159, 159), 'bust');
});

test('501: Legs, Sets, Anwurf, Average und Checkout-Quote', () => {
  let g = createGame('x01', [A, B], { start: 301, legs: 2, sets: 2 });
  const leg = [s(180), s(60), s(81), s(60), s(40, { darts: 2, doubles: 2 })];
  g = play(g, ...leg);
  let st = replay(g);
  assert.deepEqual([st.leg, st.set, st.turn, st.event.type], [2, 1, 1, 'leg']);
  assert.deepEqual(st.players.map((p) => p.rest), [301, 301]);
  assert.equal(average(st.players[0].stats), (301 / 8) * 3);
  assert.equal(checkoutRate(st.players[0].stats), 50);
  assert.deepEqual([st.players[0].stats.bestLeg, st.players[0].stats.bestCheckout], [8, 40]);
  g = play(g, s(0), ...leg); // Ben beginnt, Anna gewinnt den Satz
  st = replay(g);
  assert.deepEqual([st.set, st.leg, st.turn, st.players[0].sets, st.players[0].legs], [2, 1, 1, 1, 0]);
  g = play(g, s(0), ...leg);
  assert.equal(replay(g).turn, 0);
  g = play(g, ...leg);
  st = replay(g);
  assert.deepEqual([st.finished, st.winner], [true, 0]);
  assert.ok(g.finishedAt);
  const back = undo(g);
  assert.equal(back.finishedAt, null);
  assert.deepEqual([replay(back).players[0].rest, replay(back).turn], [40, 0]);
});

test('Überworfen: Rest bleibt, Darts zählen', () => {
  const g = play(createGame('x01', [A], { start: 301 }), s(180), s(0, { bust: true, doubles: 1 }));
  const [p] = replay(g).players;
  assert.deepEqual([p.rest, p.stats.darts, p.stats.doubleDarts, p.stats.doubleHits], [121, 6, 1, 0]);
});

test('Cricket: schließen, punkten, gewinnen', () => {
  let g = createGame('cricket', [A, B]);
  g = play(g, { hits: { 20: 5 } }, { hits: { 20: 4 } });
  let st = replay(g);
  assert.equal(st.players[0].points, 40);
  assert.equal(st.players[1].points, 0); // Anna hat die 20 schon zu
  g = play(g, { hits: { 19: 3, 18: 3, 17: 3 } }, { hits: { 19: 9 } });
  assert.equal(replay(g).players[1].points, 0);
  g = play(g, { hits: { 16: 3, 15: 3, 25: 2 } }, { hits: {} }, { hits: { 25: 1 } });
  st = replay(g);
  assert.deepEqual([st.finished, st.winner], [true, 0]);
  assert.equal(cricketHitsPossible({ 20: 9 }), true);
  assert.equal(cricketHitsPossible({ 20: 9, 19: 1 }), false);
  assert.equal(cricketHitsPossible({ 25: 7 }), false);
});

test('Cricket: alles zu, aber Punktrückstand gewinnt noch nicht', () => {
  let g = createGame('cricket', [A, B]);
  g = play(g, { hits: {} }, { hits: { 20: 9 } }, { hits: { 20: 3, 19: 3, 18: 3 } }, { hits: {} });
  g = play(g, { hits: { 17: 3, 16: 3, 15: 3 } }, { hits: {} }, { hits: { 25: 3 } });
  assert.equal(replay(g).finished, false);
  g = play(g, { hits: {} }, { hits: { 19: 9 } });
  assert.equal(replay(g).winner, 0);
});

test('Trainingsspiele', () => {
  let c = createGame('clock', [A]);
  for (let i = 0; i < 7; i++) c = addVisit(c, { count: 3 });
  assert.equal(CLOCK_TARGETS.length, 21);
  assert.ok(c.finishedAt);

  let d = createGame('doubles', [A, B]);
  for (let i = 0; i < 21; i++) d = play(d, { count: i ? 0 : 1 }, { count: 1 });
  assert.equal(replay(d).winner, 1);

  let h = createGame('highscore', [A, B]);
  for (let i = 0; i < 10; i++) h = play(h, s(60), s(60));
  assert.deepEqual([replay(h).finished, replay(h).winner], [true, null]);

  const stats = playerStats([c, d, h], 'a');
  assert.deepEqual([stats.games, stats.matches, stats.wins], [3, 2, 0]);
  assert.deepEqual([stats.clock.best, stats.doubles.best, stats.highscore.best], [21, 1, 600]);
});
