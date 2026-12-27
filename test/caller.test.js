import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startCall, visitCall, clipName } from '../js/caller.js';
import { createGame, addVisit, replay } from '../js/engine.js';
import { isPossibleVisit } from '../js/checkout.js';

const A = { id: 'a', name: 'Anna' };
const B = { id: 'b', name: 'Ben' };
const s = (score, extra) => ({ score, ...extra });
const after = (game, ...visits) => visits.reduce((g, v) => addVisit(g, v), game);
const call = (game, lang = 'en') => visitCall(game, replay(game), lang);
const start = (game, lang = 'en') => startCall(game, replay(game), lang);

test('Spielbeginn nennt, wer zuerst wirft', () => {
  assert.deepEqual(start(createGame('x01', [B, A])), ['Ben to throw first.', 'Game on!']);
  assert.deepEqual(start(createGame('x01', [A])), ['Game on!']);
  assert.deepEqual(start(createGame('x01', [A, B], { legs: 3, sets: 2 }), 'de'), ['Satz 1, Legg 1.', 'Anna wirft zuerst.', 'Game on!']);
});

test('Punkte und Rest der nächsten Person', () => {
  const g = createGame('x01', [A, B], { start: 301 });
  assert.deepEqual(call(after(g, s(180))), ['one hundred and 80!']);
  assert.deepEqual(call(after(g, s(180), s(0))), ['No score.', 'Anna, you require one hundred and 21.']);
  assert.deepEqual(call(after(g, s(180), s(100)), 'de'), ['100!', 'Anna, du brauchst 121.']);
  assert.deepEqual(call(after(g, s(180), s(26), s(0, { bust: true })), 'de'), ['Überworfen.']);
  // 169 ist nicht auszumachen
  assert.deepEqual(call(after(createGame('x01', [A], { start: 301 }), s(132))), ['one hundred and 32!']);
  assert.deepEqual(call(after(createGame('x01', [A], { start: 301 }), s(180), s(81))), ['81!', 'You require 40.']);
});

test('Leg, Satz und Spiel gewonnen', () => {
  let g = createGame('x01', [A, B], { start: 301, legs: 2, sets: 2 });
  const leg = [s(180), s(0), s(121, { darts: 3 })];
  g = after(g, ...leg);
  assert.deepEqual(call(g), ['Game shot, and the 1st leg, Anna!', '1st set, 2nd leg.', 'Ben to throw first.', 'Game on!']);
  g = after(g, s(0), ...leg);
  assert.deepEqual(call(g, 'de'), ['Satz 1 geht an Anna!', 'Satz 2, Legg 1.', 'Ben wirft zuerst.', 'Game on!']);
  g = after(g, s(0), ...leg, ...leg);
  assert.deepEqual(call(g), ['Game shot, and the match, Anna!']);
});

test('Cricket nennt Punkte, sonst Treffer', () => {
  const g = after(createGame('cricket', [A, B]), { hits: { 20: 5 } });
  assert.deepEqual(call(g), ['40 points.']);
  assert.deepEqual(call(after(g, { hits: { 19: 1 } })), ['1 mark.']);
  assert.deepEqual(call(after(g, { hits: {} }, { hits: { 20: 1 } })), ['20 points.']);
});

test('Trainingsspiele', () => {
  let g = createGame('highscore', [A, B]);
  for (let i = 0; i < 10; i++) g = after(g, s(60), s(i ? 60 : 100));
  assert.deepEqual(call(g), ['60!', 'Ben wins!']);
  let c = createGame('clock', [A]);
  assert.deepEqual(call(after(c, { count: 0 }), 'de'), ['Kein Treffer.']);
  for (let i = 0; i < 7; i++) c = after(c, { count: 3 });
  assert.deepEqual(call(c, 'de'), ['3 Treffer.', 'Geschafft!']);
});

test('Aufnahmen: jeder Baustein ist vorhanden', () => {
  const index = JSON.parse(readFileSync(new URL('../audio/caller.json', import.meta.url)));
  const size = readFileSync(new URL('../audio/caller.bin', import.meta.url)).length;
  const has = (key) => Object.hasOwn(index, key);
  assert.equal(Object.values(index).reduce((sum, [, length]) => sum + length, 0), size);
  const name = (p) => clipName(p.name, p.id === 'a' ? 0 : 1, has);
  const check = (game) => {
    const state = replay(game);
    const keys = [...startCall(game, state, 'clips', name), ...(game.visits.length ? visitCall(game, state, 'clips', name) : [])].flat();
    for (const key of keys) assert.ok(has(key), key);
    return keys;
  };
  for (const players of [[A], [A, { id: 'b', name: 'Xaverl99' }]]) {
    for (let score = 0; score <= 180; score++) {
      if (!isPossibleVisit(score)) continue;
      check(after(createGame('x01', players, { start: 501 }), s(score)));
      check(after(createGame('highscore', players), s(score)));
    }
    for (let rest = 2; rest <= 170; rest++) check({ ...createGame('x01', players), config: { start: rest, legs: 1, sets: 1 } , visits: Array.from(players, () => s(0)) });
    for (let n = 0; n <= 9; n++) check(after(createGame('cricket', players), { hits: { 20: n } }));
    for (let n = 0; n <= 3; n++) check(after(createGame('clock', players), { count: n }));
    let g = createGame('x01', players, { start: 40, legs: 15, sets: 3 });
    for (let i = 0; i < 100 && !replay(g).finished; i++) { g = after(g, s(40, { darts: 1 })); check(g); }
    g = createGame('x01', players, { start: 40, legs: 1, sets: 15 });
    for (let i = 0; i < 100 && !replay(g).finished; i++) { g = after(g, s(40, { darts: 1 })); check(g); }
    let h = createGame('highscore', players);
    for (let i = 0; i < 10 * players.length; i++) h = after(h, s(i ? 60 : 100));
    check(h);
  }
});

test('Aufnahmen: Namen', () => {
  const has = (key) => ['N:felix', 'N:jürgen'].includes(key);
  assert.equal(clipName(' Felix ', 0, has), 'felix');
  assert.equal(clipName('Jürgen M.', 1, has), 'jürgen');
  assert.equal(clipName('Dartgott', 1, has), 'player2');
});
