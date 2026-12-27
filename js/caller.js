// Der Caller: Texte der Ansagen und ihre Ausgabe über die Sprachausgabe des Geräts.

import { MODES } from './engine.js';
import { checkoutOptions } from './checkout.js';

export const CALLER_LANGS = { en: 'Englisch', de: 'Deutsch' };

const ordinal = (n) => {
  const tens = n % 100;
  return `${n}${(tens > 10 && tens < 14) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};
// Ausgeschrieben, weil amerikanische Stimmen das „and“ sonst weglassen.
const enNumber = (n) => (n < 100 ? String(n) : `one hundred${n > 100 ? ` and ${n - 100}` : ''}`);

// name ist null, wenn nur eine Person spielt.
const TEXT = {
  en: {
    first: (name) => `${name} to throw first.`,
    leg: (leg, set) => (set ? `${ordinal(set)} set, ${ordinal(leg)} leg.` : `${ordinal(leg)} leg.`),
    score: (n) => (n ? `${enNumber(n)}!` : 'No score.'),
    bust: 'No score.',
    require: (name, n) => `${name ? `${name}, you` : 'You'} require ${enNumber(n)}.`,
    points: (n) => `${n} points.`,
    marks: (n) => (n ? `${n} ${n === 1 ? 'mark' : 'marks'}.` : 'No score.'),
    hits: (n) => (n ? `${n} ${n === 1 ? 'hit' : 'hits'}.` : 'No hit.'),
    legWon: (name, leg) => `Game shot, and the ${ordinal(leg)} leg${name ? `, ${name}` : ''}!`,
    setWon: (name, set) => `Game shot, and the ${ordinal(set)} set${name ? `, ${name}` : ''}!`,
    matchWon: (name) => (name ? `Game shot, and the match, ${name}!` : 'Game shot!'),
    trainingWon: (name) => (name ? `${name} wins!` : 'Well done!'),
    draw: "It's a draw.",
  },
  // „Legg“ statt „Leg“, sonst lesen deutsche Stimmen es wie in „leg das hin“.
  de: {
    first: (name) => `${name} wirft zuerst.`,
    leg: (leg, set) => (set ? `Satz ${set}, Legg ${leg}.` : `Legg ${leg}.`),
    score: (n) => (n ? `${n}!` : 'Keine Punkte.'),
    bust: 'Überworfen.',
    require: (name, n) => `${name ? `${name}, du` : 'Du'} brauchst ${n}.`,
    points: (n) => `${n} Punkte.`,
    marks: (n) => (n ? `${n} Treffer.` : 'Kein Treffer.'),
    hits: (n) => (n ? `${n} Treffer.` : 'Kein Treffer.'),
    legWon: (name, leg) => `Legg ${leg} ${name ? `geht an ${name}` : 'geschafft'}!`,
    setWon: (name, set) => `Satz ${set} ${name ? `geht an ${name}` : 'geschafft'}!`,
    matchWon: (name) => (name ? `${name} gewinnt das Spiel!` : 'Geschafft!'),
    trainingWon: (name) => (name ? `${name} gewinnt!` : 'Geschafft!'),
    draw: 'Unentschieden.',
  },
};

const nameIn = (state, index, nameOf) => (state.players.length > 1 ? nameOf(state.players[index]) : null);

/** Ansage zum Beginn eines Spiels, Legs oder Satzes, als Liste von Sätzen. */
export function startCall(game, state, lang, nameOf = (p) => p.name) {
  const text = TEXT[lang];
  const { legs, sets } = game.config;
  const name = nameIn(state, state.turn, nameOf);
  const calls = [];
  if (!MODES[game.mode].training && (legs > 1 || sets > 1)) calls.push(text.leg(state.leg, sets > 1 ? state.set : 0));
  if (name) calls.push(text.first(name));
  return [...calls, 'Game on!'];
}

/** Ansage zur letzten Aufnahme, als Liste von Sätzen. */
export function visitCall(game, state, lang, nameOf = (p) => p.name) {
  const text = TEXT[lang];
  const { training } = MODES[game.mode];
  const entry = state.log.at(-1);
  const { visit } = entry;

  if (!training) {
    if (state.finished) return [text.matchWon(nameIn(state, state.winner, nameOf))];
    if (state.event) {
      const name = nameIn(state, state.event.player, nameOf);
      const won = state.event.type === 'set' ? text.setWon(name, entry.set) : text.legWon(name, entry.leg);
      return [won, ...startCall(game, state, lang, nameOf)];
    }
  }

  const calls = [];
  if (game.mode === 'cricket') {
    const before = state.log.slice(0, -1).findLast((e) => e.player === entry.player && e.set === entry.set && e.leg === entry.leg);
    const points = entry.points - (before?.points ?? 0);
    calls.push(points ? text.points(points) : text.marks(Object.values(visit.hits).reduce((a, b) => a + b, 0)));
  } else if (visit.count != null) calls.push(text.hits(visit.count));
  else calls.push(visit.bust ? text.bust : text.score(visit.score));

  if (state.finished) {
    calls.push(state.winner === null ? text.draw : text.trainingWon(nameIn(state, state.winner, nameOf)));
  } else if (game.mode === 'x01') {
    const { rest } = state.players[state.turn];
    if (checkoutOptions(rest).length) calls.push(text.require(nameIn(state, state.turn, nameOf), rest));
  }
  return calls;
}

/* ---------- Sprachausgabe ---------- */

const synth = globalThis.speechSynthesis;
export const callerSupported = Boolean(synth && globalThis.SpeechSynthesisUtterance);
synth?.getVoices(); // stößt in manchen Browsern erst das Laden der Stimmen an

const REGION = { en: 'en-gb', de: 'de-de' };
const PREFERRED = /Daniel|George|Ryan|UK English Male|Markus|Stefan|Conrad|Anna|Google Deutsch/;

/** Beste Stimme einer Sprache. Stimmen, die das Internet brauchen, nur wenn es keine andere gibt. */
function findVoice(lang) {
  const tag = (v) => v.lang.toLowerCase().replace('_', '-');
  const rank = (v) => (v.localService ? 4 : 0) + (tag(v) === REGION[lang] ? 2 : 0) + (PREFERRED.test(v.name) ? 1 : 0);
  return synth.getVoices()
    .filter((v) => tag(v).split('-')[0] === lang && (v.localService || navigator.onLine))
    .sort((a, b) => rank(b) - rank(a))[0];
}

/** Sprache, die das Gerät wirklich sprechen kann. Ohne passende Stimme wird die andere genommen. */
export function spokenLang(lang) {
  if (!callerSupported || findVoice(lang)) return lang;
  const other = lang === 'en' ? 'de' : 'en';
  return findVoice(other) ? other : lang;
}

let speaking = []; // Referenz halten, sonst brechen manche Browser mitten im Satz ab
let timer;

export function silence() {
  clearTimeout(timer);
  if (callerSupported && (synth.speaking || synth.pending)) synth.cancel();
}

/** Spricht die Sätze. Eine noch laufende Ansage wird abgebrochen. */
export function speak(calls, lang) {
  if (!callerSupported) return;
  const busy = synth.speaking || synth.pending;
  silence();
  const voice = findVoice(lang);
  speaking = calls.map((call) => {
    const u = new SpeechSynthesisUtterance(call);
    u.lang = voice?.lang ?? REGION[lang];
    if (voice) u.voice = voice;
    if (/^(one hundred and 80|180)!/.test(call)) u.rate = 0.75; // die 180 wird zelebriert
    return u;
  });
  const start = () => speaking.forEach((u) => synth.speak(u));
  // Direkt nach dem Abbrechen verschlucken manche Browser die nächste Ansage.
  if (busy) timer = setTimeout(start, 80); else start();
}
