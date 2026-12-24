// Alles liegt lokal im Browser dieses Geräts.
import { MODES, replay } from './engine.js';

const KEY = 'darts-counter-v1';
const empty = () => ({ players: [], games: [], active: null, prefs: {} });

const usableGame = (game) => {
  try {
    if (!MODES[game.mode] || !game.id || !game.players.length || !Array.isArray(game.visits)) return false;
    replay(game);
    return true;
  } catch { return false; }
};

function clean(data) {
  return {
    players: (data.players ?? []).filter((p) => p?.id && typeof p.name === 'string'),
    games: (data.games ?? []).filter(usableGame),
    active: data.active && usableGame(data.active) ? data.active : null,
    prefs: data.prefs ?? {},
  };
}

export function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY)) ?? empty()); } catch { return empty(); }
}

/** Liefert false, wenn der Browser nicht speichern konnte. */
export function save(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { return false; }
}

export const exportData = (db) => JSON.stringify({ app: 'darts-counter', players: db.players, games: db.games });

/** Fügt eine Sicherung hinzu, ohne Vorhandenes zu überschreiben. Liefert die Zahl neuer Spiele. */
export function importData(db, text) {
  const raw = JSON.parse(text);
  if (raw?.app !== 'darts-counter') throw new Error('Keine Darts-Counter-Sicherung');
  const data = clean(raw);
  const add = (list, items) => {
    const known = new Set(list.map((x) => x.id));
    const fresh = items.filter((x) => !known.has(x.id));
    list.push(...fresh);
    return fresh.length;
  };
  add(db.players, data.players);
  return add(db.games, data.games);
}
