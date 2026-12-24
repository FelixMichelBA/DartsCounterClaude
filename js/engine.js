// Spiellogik ohne Oberfläche. Ein Spiel ist eine Liste von Aufnahmen; der Spielstand
// wird immer daraus neu berechnet. Rückgängig heißt also: letzte Aufnahme entfernen.

import { checkoutOptions } from './checkout.js';

export const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25];
export const CLOCK_TARGETS = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];
export const HIGHSCORE_ROUNDS = 10;

export const MODES = {
  x01: { name: 'X01', training: false },
  cricket: { name: 'Cricket', training: false },
  clock: { name: 'Around the Clock', training: true },
  doubles: { name: 'Doppel-Training', training: true },
  highscore: { name: 'Highscore', training: true },
};

export function gameName(game) {
  return game.mode === 'x01' ? String(game.config.start) : MODES[game.mode].name;
}

export function createGame(mode, players, config = {}, now = Date.now()) {
  return {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    mode,
    players: players.map(({ id, name }) => ({ id, name })),
    config: { start: 501, legs: 1, sets: 1, trackDoubles: true, ...config },
    visits: [],
    startedAt: now,
    finishedAt: null,
  };
}

const x01Stats = () => ({
  points: 0, darts: 0, first9Points: 0, first9Darts: 0, n100: 0, n140: 0, n180: 0,
  doubleDarts: 0, doubleHits: 0, bestCheckout: 0, bestLeg: 0, highVisit: 0,
});

const RULES = {
  x01: {
    leg: (game) => ({ rest: game.config.start, legDarts: 0 }),
    stats: x01Stats,
    apply(state, p, visit) {
      const { stats } = p;
      const darts = visit.darts ?? 3;
      const points = visit.bust ? 0 : visit.score;
      if (p.legDarts < 9) { stats.first9Points += points; stats.first9Darts += darts; }
      p.rest -= points;
      p.legDarts += darts;
      stats.points += points;
      stats.darts += darts;
      stats.highVisit = Math.max(stats.highVisit, points);
      if (points === 180) stats.n180++;
      else if (points >= 140) stats.n140++;
      else if (points >= 100) stats.n100++;
      // Nur zählen, wenn erfasst, sonst wäre die Quote geschönt.
      if (visit.doubles != null) {
        stats.doubleDarts += visit.doubles;
        if (p.rest === 0) stats.doubleHits++;
      }
      if (p.rest === 0) {
        stats.bestCheckout = Math.max(stats.bestCheckout, points);
        stats.bestLeg = stats.bestLeg ? Math.min(stats.bestLeg, p.legDarts) : p.legDarts;
        return state.turn;
      }
      return null;
    },
  },
  cricket: {
    leg: () => ({ marks: Object.fromEntries(CRICKET_TARGETS.map((t) => [t, 0])), points: 0 }),
    stats: () => ({ marks: 0, rounds: 0 }),
    apply(state, p, visit) {
      const others = state.players.filter((o) => o !== p);
      for (const [target, hits] of Object.entries(visit.hits)) {
        const before = p.marks[target];
        const extra = Math.max(0, before + hits - 3);
        p.marks[target] = Math.min(3, before + hits);
        const scores = extra > 0 && others.some((o) => o.marks[target] < 3);
        if (scores) p.points += extra * Number(target);
        p.stats.marks += p.marks[target] - before + (scores ? extra : 0);
      }
      p.stats.rounds++;
      const closed = CRICKET_TARGETS.every((t) => p.marks[t] === 3);
      return closed && others.every((o) => p.points >= o.points) ? state.turn : null;
    },
  },
  clock: {
    leg: () => ({ position: 0 }),
    stats: () => ({ hits: 0, darts: 0 }),
    apply(state, p, visit) {
      p.position = Math.min(CLOCK_TARGETS.length, p.position + visit.count);
      p.stats.hits += visit.count;
      p.stats.darts += visit.darts ?? 3;
      return p.position === CLOCK_TARGETS.length ? state.turn : null;
    },
  },
  doubles: {
    leg: () => ({ position: 0, hits: 0 }),
    stats: () => ({ hits: 0, darts: 0 }),
    apply(state, p, visit) {
      p.position++;
      p.hits += visit.count;
      p.stats.hits += visit.count;
      p.stats.darts += 3;
      return bestAfterAll(state, CLOCK_TARGETS.length, (o) => o.position, (o) => o.hits);
    },
  },
  highscore: {
    leg: () => ({ total: 0, rounds: 0 }),
    stats: x01Stats,
    apply(state, p, visit) {
      p.rounds++;
      p.total += visit.score;
      p.stats.points += visit.score;
      p.stats.darts += 3;
      p.stats.highVisit = Math.max(p.stats.highVisit, visit.score);
      if (visit.score === 180) p.stats.n180++;
      else if (visit.score >= 140) p.stats.n140++;
      else if (visit.score >= 100) p.stats.n100++;
      return bestAfterAll(state, HIGHSCORE_ROUNDS, (o) => o.rounds, (o) => o.total);
    },
  },
};

/** Index des Besten, -1 bei Gleichstand, null solange noch jemand werfen muss. */
function bestAfterAll(state, rounds, played, value) {
  if (state.players.some((p) => played(p) < rounds)) return null;
  const best = Math.max(...state.players.map(value));
  const leaders = state.players.filter((p) => value(p) === best);
  return leaders.length === 1 ? state.players.indexOf(leaders[0]) : -1;
}

/** Berechnet den kompletten Spielstand aus den Aufnahmen. */
export function replay(game) {
  const rules = RULES[game.mode];
  const count = game.players.length;
  const match = MODES[game.mode].training ? { legs: 1, sets: 1 } : game.config;
  const state = {
    players: game.players.map((p) => ({
      ...p, ...rules.leg(game), legs: 0, sets: 0, legsWon: 0, last: null, stats: rules.stats(),
    })),
    turn: 0, set: 1, leg: 1, setStarter: 0, legStarter: 0,
    finished: false, winner: null, event: null, log: [],
  };
  for (const visit of game.visits) {
    if (state.finished) break;
    const p = state.players[state.turn];
    const entry = { player: state.turn, set: state.set, leg: state.leg, visit };
    const winner = rules.apply(state, p, visit);
    p.last = visit;
    entry.rest = p.rest;
    entry.points = p.points;
    state.log.push(entry);
    state.event = null;
    if (winner === null) {
      state.turn = (state.turn + 1) % count;
      continue;
    }
    if (winner === -1) { state.finished = true; break; }

    const w = state.players[winner];
    w.legs++;
    w.legsWon++;
    const setWon = w.legs >= match.legs;
    if (setWon) w.sets++;
    if (w.sets >= match.sets) {
      state.finished = true;
      state.winner = winner;
      break;
    }
    state.event = { type: setWon ? 'set' : 'leg', player: winner };
    if (setWon) {
      state.set++;
      state.leg = 1;
      state.setStarter = (state.setStarter + 1) % count;
      state.legStarter = state.setStarter;
      for (const o of state.players) o.legs = 0;
    } else {
      state.leg++;
      state.legStarter = (state.legStarter + 1) % count;
    }
    state.turn = state.legStarter;
    for (const o of state.players) Object.assign(o, rules.leg(game), { last: null });
  }
  return state;
}

export function addVisit(game, visit, now = Date.now()) {
  const next = { ...game, visits: [...game.visits, visit] };
  return { ...next, finishedAt: replay(next).finished ? now : null };
}

export function undo(game) {
  return { ...game, visits: game.visits.slice(0, -1), finishedAt: null };
}

/** Ordnet eine eingegebene Summe ein: 'score', 'bust' oder 'finish'. */
export function classifyScore(rest, score) {
  const left = rest - score;
  if (left === 0) return checkoutOptions(rest).length ? 'finish' : 'bust';
  return left < 2 ? 'bust' : 'score';
}

/** Passen diese Cricket-Treffer in drei Darts? */
export function cricketHitsPossible(hits) {
  let darts = 0;
  for (const [target, n] of Object.entries(hits)) darts += Math.ceil(n / (target === '25' ? 2 : 3));
  return darts <= 3;
}

const ratio = (a, b, factor = 1) => (b ? (a / b) * factor : null);
export const average = (s) => ratio(s.points, s.darts, 3);
export const first9 = (s) => ratio(s.first9Points, s.first9Darts, 3);
export const checkoutRate = (s) => ratio(s.doubleHits, s.doubleDarts, 100);
export const hitRate = (s) => ratio(s.hits, s.darts, 100);
export const marksPerRound = (s) => ratio(s.marks, s.rounds);

/** Fasst alle beendeten Spiele eines Spielers zusammen. */
export function playerStats(games, playerId) {
  const total = x01Stats();
  const result = {
    games: 0, matches: 0, wins: 0, x01: total, x01Games: 0,
    cricket: { games: 0, wins: 0, marks: 0, rounds: 0 },
    clock: { games: 0, best: null }, doubles: { games: 0, best: null, hits: 0, darts: 0 },
    highscore: { games: 0, best: null, n180: 0 }, history: [],
  };
  for (const game of games) {
    const index = game.players.findIndex((p) => p.id === playerId);
    if (index < 0 || !game.finishedAt) continue;
    const state = replay(game);
    const { stats, position, legsWon } = state.players[index];
    const won = game.players.length > 1 && state.winner === index;
    result.games++;
    if (game.players.length > 1) { result.matches++; if (won) result.wins++; }
    result.history.push({ game, won, draw: state.winner === null, stats });
    if (game.mode === 'x01') {
      result.x01Games++;
      for (const key of Object.keys(total)) {
        if (key === 'bestLeg') continue;
        const max = key === 'bestCheckout' || key === 'highVisit';
        total[key] = max ? Math.max(total[key], stats[key]) : total[key] + stats[key];
      }
      // Bestes Leg nur für 501, sonst ist die Zahl nicht vergleichbar.
      if (legsWon && game.config.start === 501) {
        total.bestLeg = total.bestLeg ? Math.min(total.bestLeg, stats.bestLeg) : stats.bestLeg;
      }
    } else if (game.mode === 'cricket') {
      result.cricket.games++;
      if (won) result.cricket.wins++;
      result.cricket.marks += stats.marks;
      result.cricket.rounds += stats.rounds;
    } else if (game.mode === 'clock') {
      result.clock.games++;
      if (position === CLOCK_TARGETS.length) {
        result.clock.best = Math.min(result.clock.best ?? Infinity, stats.darts);
      }
    } else if (game.mode === 'doubles') {
      result.doubles.games++;
      result.doubles.hits += stats.hits;
      result.doubles.darts += stats.darts;
      result.doubles.best = Math.max(result.doubles.best ?? 0, stats.hits);
    } else {
      result.highscore.games++;
      result.highscore.n180 += stats.n180;
      result.highscore.best = Math.max(result.highscore.best ?? 0, stats.points);
    }
  }
  result.history.sort((a, b) => b.game.finishedAt - a.game.finishedAt);
  return result;
}
