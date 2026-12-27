import { suggestCheckout, checkoutOptions, isPossibleVisit, maxDartsAtDouble } from './checkout.js';
import {
  MODES, CRICKET_TARGETS, CLOCK_TARGETS, HIGHSCORE_ROUNDS, gameName, createGame, addVisit, undo, replay,
  classifyScore, cricketHitsPossible, average, first9, checkoutRate, hitRate, marksPerRound, playerStats,
} from './engine.js';
import { load, save, exportData, importData } from './store.js';
import { boardSvg } from './board.js';
import { CALLERS, callerSupported, synthSupported, spokenLang, clipName, startCall, visitCall, speak, silence } from './caller.js';
import * as clips from './clips.js';

const db = load();
const root = document.getElementById('app');
const dialog = document.getElementById('dialog');
const toastBox = document.getElementById('toast');
const MAX_PLAYERS = 4;

let input = '';        // getippte Summe
let hits = {};         // angetippte Cricket-Treffer der laufenden Aufnahme
let setup = null;      // Auswahl auf der Startseite eines Spiels
let installPrompt = null;

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v, digits = 1) => (v == null ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const pct = (v) => (v == null ? '–' : `${num(v)} %`);
const orDash = (v) => v || '–';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const date = (ms) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const playerName = (p) => db.players.find((x) => x.id === p.id)?.name ?? p.name;
const targetName = (t) => (Number(t) === 25 ? 'Bull' : String(t));
const doubleName = (t) => (t === 25 ? 'Bull' : `D${t}`);

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  toastBox.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove('show'), 2800);
}

function persist() {
  if (!save(db)) toast('Speichern nicht möglich. Der Speicher im Browser ist voll oder gesperrt.');
}

/** Zeigt einen Dialog; liefert den Wert der gedrückten Taste oder null bei Abbruch. */
function ask(title, body) {
  dialog.innerHTML = `<form method="dialog"><h2>${title}</h2>${body}</form>`;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue || null), { once: true });
  });
}
const choice = (value, label, cls = '') => `<button value="${esc(value)}" class="${cls}">${label}</button>`;
const confirmDialog = async (title, text, yes) => (await ask(title,
  `<p>${text}</p><div class="row">${choice('', 'Abbrechen')}${choice('yes', yes, 'primary')}</div>`)) === 'yes';

/* ---------- Caller ---------- */

// Früher gespeichertes „en“ meinte die Aufnahmen und fällt deshalb auf arena zurück.
const callerKind = () => (synthSupported && Object.hasOwn(CALLERS, db.prefs.caller ?? '') ? db.prefs.caller : 'arena');
const callerOn = () => callerSupported && !db.prefs.callerOff;
const arenaOn = () => callerOn() && callerKind() === 'arena';

/** Spricht die Ansage zum aktuellen Stand; build ist startCall oder visitCall. */
function announce(build, state = replay(db.active)) {
  if (!callerOn()) return;
  const game = db.active;
  const device = () => {
    const lang = spokenLang(CALLERS[callerKind()].lang);
    speak(build(game, state, lang, playerName), lang);
  };
  if (!arenaOn()) { device(); return; }
  silence();
  const name = (p) => clipName(playerName(p), game.players.findIndex((x) => x.id === p.id));
  const record = async () => {
    // Direkt nach dem Öffnen laden die Aufnahmen noch; lange warten soll die Ansage darauf nicht.
    const wait = new Promise((resolve) => { setTimeout(resolve, 1500, false); });
    if (!clips.ready() && !await Promise.race([clips.loadClips(), wait])) return false;
    return db.active === game ? clips.play(build(game, state, 'clips', name).flat()) : true;
  };
  record().then((ok) => { if (!ok && db.active === game) device(); });
}

/** Lädt die Aufnahmen, sobald sie gebraucht werden könnten. */
const prepareCaller = () => (arenaOn() ? clips.loadClips() : Promise.resolve(false));

function callerChoice() {
  if (!callerSupported) return '';
  const chip = (value, label, on) => `<button class="chip" data-a="caller" data-v="${value}" aria-pressed="${on}">${label}</button>`;
  return `<section><h2>Caller</h2>
    <p class="hint">Sagt Punkte, Rest zum Checkout und Gewinner an.</p>
    <div class="chips">${chip('off', 'Aus', !callerOn())}${Object.entries(CALLERS).filter(([kind]) => kind === 'arena' || synthSupported)
      .map(([kind, { label }]) => chip(kind, label, callerOn() && kind === callerKind())).join('')}</div>
    <p class="hint">Arena ist die eigene Caller-Stimme auf Englisch, System nutzt die Stimmen deines Geräts.</p></section>`;
}

const callerToggle = () => (callerSupported ? `<button class="quiet sound" data-a="caller-toggle" aria-pressed="${callerOn()}" aria-label="Caller" title="Caller ${callerOn() ? 'ausschalten' : 'einschalten'}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/><path d="${callerOn() ? 'M16.5 8.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13' : 'M16.5 9.5l5 5m0-5l-5 5'}"/></svg></button>` : '');

/* ---------- Ansichten ---------- */

const page = (title, content, cls = '') => `
  <header class="bar"><a class="btn quiet" href="#/">Zurück</a><h1>${title}</h1></header>
  <main class="page ${cls}">${content}</main>`;

function homeView() {
  const running = db.active && !db.active.finishedAt;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const tile = (href, name, text) => `<a class="tile" href="${href}"><strong>${name}</strong><span>${text}</span></a>`;
  let install = '';
  if (!standalone && installPrompt) install = '<button class="quiet" data-a="install">App installieren</button>';
  else if (!standalone && ios) install = '<p class="hint">Als App nutzen: in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.</p>';
  return `<main class="home">
    <div class="hero">${boardSvg()}<h1>Darts Counter</h1></div>
    <div class="menu">
      ${running ? `<section class="resume"><div><strong>${gameName(db.active)} läuft noch</strong>
        <span>${db.active.players.map((p) => esc(playerName(p))).join(', ')}</span></div>
        <button class="quiet" data-a="discard">Verwerfen</button><a class="btn primary" href="#/spiel">Fortsetzen</a></section>` : ''}
      <h2>Normale Spiele</h2>
      <nav class="tiles">
        ${tile('#/neu/501', '501', 'Double Out')}
        ${tile('#/neu/301', '301', 'Double Out')}
        ${tile('#/neu/cricket', 'Cricket', '15 bis 20 und Bull')}
      </nav>
      <h2>Training</h2>
      <nav class="tiles">
        ${tile('#/neu/clock', 'Around the Clock', '1 bis 20, dann Bull')}
        ${tile('#/neu/doubles', 'Doppel-Training', 'Jedes Doppel, 3 Darts')}
        ${tile('#/neu/highscore', 'Highscore', `${HIGHSCORE_ROUNDS} Aufnahmen`)}
      </nav>
      <a class="btn wide" href="#/statistik">Statistik und Spielverlauf</a>
      ${install}
    </div></main>`;
}

const START_BY = {
  bull: { label: 'Ausbullen', hint: 'Jeder wirft vor dem Spiel einen Dart aufs Bull. Wer am nächsten dran ist, beginnt.' },
  coin: { label: 'Münzwurf', hint: 'Der Zufall entscheidet, wer beginnt.' },
  set: { label: 'Selbst setzen', hint: 'Tippe an, wer zuerst wirft.' },
};

function setupView(kind) {
  const mode = kind === '501' || kind === '301' ? 'x01' : kind;
  if (!MODES[mode] || kind === 'x01') return homeView();
  if (setup?.kind !== kind) {
    const known = (db.prefs.selected ?? []).filter((id) => db.players.some((p) => p.id === id));
    setup = { kind, mode, selected: known, legs: db.prefs.legs ?? 1, sets: db.prefs.sets ?? 1, trackDoubles: db.prefs.trackDoubles ?? true, startBy: db.prefs.startBy ?? 'bull', starter: null };
  }
  const title = mode === 'x01' ? kind : MODES[mode].name;
  const chips = db.players.map((p) => {
    const pos = setup.selected.indexOf(p.id);
    return `<button class="chip" data-a="toggle-player" data-v="${esc(p.id)}" aria-pressed="${pos >= 0}">${pos >= 0 ? `<b>${pos + 1}</b>` : ''}${esc(p.name)}</button>`;
  }).join('');
  const stepper = (key, label) => `<div class="stepper"><span>${label}</span>
    <button data-a="step" data-v="${key}:-1" aria-label="${label} weniger" ${setup[key] <= 1 ? 'disabled' : ''}>−</button>
    <output>${setup[key]}</output>
    <button data-a="step" data-v="${key}:1" aria-label="${label} mehr" ${setup[key] >= 15 ? 'disabled' : ''}>+</button></div>`;
  const chosen = setup.selected.map((id) => db.players.find((p) => p.id === id));
  if (!setup.selected.includes(setup.starter)) setup.starter = setup.selected[0];
  const option = (action, value, label, on) => `<button class="chip" data-a="${action}" data-v="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
  const starter = MODES[mode].training || chosen.length < 2 ? '' : `<section><h2>Wer beginnt?</h2>
      <div class="chips">${Object.entries(START_BY).map(([key, { label }]) => option('start-by', key, label, setup.startBy === key)).join('')}</div>
      <p class="hint">${START_BY[setup.startBy].hint}</p>
      ${setup.startBy === 'set' ? `<div class="chips">${chosen.map((p) => option('starter', p.id, p.name, setup.starter === p.id)).join('')}</div>` : ''}</section>`;
  return page(title, `
    <section><h2>Wer spielt?</h2>
      <p class="hint">Bis zu ${MAX_PLAYERS} Spieler. Die Nummer zeigt die Reihenfolge.</p>
      ${chips ? `<div class="chips">${chips}</div>` : ''}
      <form class="add" data-form="add-player"><input id="new-player" name="name" maxlength="20" autocomplete="off" placeholder="Neuer Spieler" aria-label="Name des neuen Spielers"><button>Hinzufügen</button></form>
    </section>
    ${MODES[mode].training ? '' : `<section><h2>Spiellänge</h2>
      ${stepper('legs', 'Legs zum Satzgewinn')}${stepper('sets', 'Sätze zum Sieg')}</section>`}
    ${starter}
    ${mode === 'x01' ? `<label class="check"><input type="checkbox" data-change="track" ${setup.trackDoubles ? 'checked' : ''}>
      <span>Checkout-Quote erfassen<small>Fragt bei Doppel-Chancen kurz nach, wie viele Darts auf ein Doppel gingen.</small></span></label>` : ''}
    ${callerChoice()}
    <button class="primary wide big" data-a="start" ${setup.selected.length ? '' : 'disabled'}>Spiel starten</button>`, 'narrow');
}

const dartsMark = '<svg class="turn" viewBox="0 0 24 10" aria-label="ist dran"><path d="M0 5h9M9 3h8v4H9zM17 5l7-5v10z" stroke="currentColor" stroke-width="1.6" fill="currentColor"/></svg>';

function playerPanels(game, state) {
  const match = !MODES[game.mode].training;
  return `<section class="players n${state.players.length}" aria-label="Spielstand">${state.players.map((p, i) => {
    const active = i === state.turn;
    const main = { x01: p.rest, cricket: p.points, clock: p.position < CLOCK_TARGETS.length ? targetName(CLOCK_TARGETS[p.position]) : '✓', doubles: p.hits, highscore: p.total }[game.mode];
    const info = {
      x01: `Ø ${num(average(p.stats))}`,
      cricket: `${num(marksPerRound(p.stats), 2)} Marks/Runde`,
      clock: `${plural(p.stats.darts, 'Dart', 'Darts')}`,
      doubles: `${pct(hitRate(p.stats))} Treffer`,
      highscore: `Ø ${num(average(p.stats))}`,
    }[game.mode];
    const last = game.mode === 'x01' || game.mode === 'highscore'
      ? (p.last ? `<span>Zuletzt ${p.last.bust ? 'überworfen' : p.last.score}</span>` : '') : '';
    const score = match ? `<span class="legs">${game.config.sets > 1 ? `Sätze ${p.sets} · ` : ''}Legs ${p.legs}</span>` : '';
    return `<article class="player ${active ? 'active' : ''}"><div class="who"><span class="name">${esc(playerName(p))}</span>${active ? dartsMark : ''}${score}</div>
      <div class="score"><span>${main}</span></div><div class="meta"><span>${info}</span>${last}</div></article>`;
  }).join('')}</section>`;
}

function sumPad(game, state) {
  const p = state.players[state.turn];
  const x01 = game.mode === 'x01';
  let strip = '';
  if (x01) {
    const route = suggestCheckout(p.rest);
    strip = route ? `<span>Checkout</span> ${route.map((d) => `<b>${d}</b>`).join(' ')}`
      : p.rest <= 170 ? 'Kein Checkout mit drei Darts' : '';
  } else strip = `Aufnahme ${Math.min(p.rounds + 1, HIGHSCORE_ROUNDS)} von ${HIGHSCORE_ROUNDS}`;
  const key = (k) => `<button class="key" data-a="digit" data-v="${k}">${k}</button>`;
  return `<div class="strip">${strip}</div>
    <section class="pad sum" aria-label="Eingabe">
      <div class="entry"><label>Summe für ${esc(playerName(p))}</label><output id="entry">${input || '<i>0</i>'}</output></div>
      <div class="quick">${[26, 41, 45, 60, 85, 100, 140, 180].map((n) => `<button data-a="quick" data-v="${n}">${n}</button>`).join('')}</div>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}
        <button class="key soft" data-a="back" aria-label="Ziffer löschen">⌫</button>${key(0)}<button class="key primary" data-a="ok">OK</button></div>
      <div class="actions"><button data-a="undo" ${game.visits.length ? '' : 'disabled'}>Rückgängig</button>
        ${x01 ? `<button data-a="bust" ${p.rest <= 181 ? '' : 'disabled'}>Überworfen</button>` : ''}</div>
    </section>`;
}

const markIcon = (n) => `<svg class="mark" viewBox="0 0 24 24" role="img" aria-label="${n} von 3">${n > 0 ? '<path d="M5 19 19 5"/>' : ''}${n > 1 ? '<path d="M5 5l14 14"/>' : ''}${n > 2 ? '<circle cx="12" cy="12" r="10"/>' : ''}</svg>`;

function cricketPad(game, state) {
  const p = state.players[state.turn];
  const used = Object.values(hits).some(Boolean);
  return `<section class="pad cricket" aria-label="Eingabe">
      <p class="hint">Treffer antippen: Single 1×, Double 2×, Triple 3×.</p>
      <div class="grid" style="--n:${state.players.length}">
        ${CRICKET_TARGETS.map((t) => {
          const dead = state.players.every((o) => o.marks[t] === 3);
          return `<button class="target" data-a="hit" data-v="${t}" ${dead ? 'disabled' : ''}>${targetName(t)}${hits[t] ? `<b>+${hits[t]}</b>` : ''}</button>
            ${state.players.map((o, i) => `<div class="cell ${i === state.turn ? 'active' : ''}">${markIcon(Math.min(3, o.marks[t] + (o === p ? hits[t] ?? 0 : 0)))}</div>`).join('')}`;
        }).join('')}
      </div>
      <div class="actions"><button data-a="undo" ${used || game.visits.length ? '' : 'disabled'}>Rückgängig</button>
        <button class="primary" data-a="cricket-ok">${used ? 'Weiter' : 'Kein Treffer'}</button></div>
    </section>`;
}

function countPad(game, state) {
  const p = state.players[state.turn];
  const clock = game.mode === 'clock';
  const left = CLOCK_TARGETS.slice(p.position);
  const text = clock ? `Danach: ${left.slice(1, 4).map(targetName).join(', ') || 'geschafft'}` : `Feld ${p.position + 1} von ${CLOCK_TARGETS.length}`;
  return `<section class="pad count" aria-label="Eingabe">
      <div class="aim"><span>Ziel für ${esc(playerName(p))}</span><strong>${clock ? targetName(left[0]) : doubleName(left[0])}</strong><span>${text}</span></div>
      <p class="hint">${clock ? 'Wie viele Felder hast du mit dieser Aufnahme geschafft?' : 'Wie viele der drei Darts haben getroffen?'}</p>
      <div class="counts">${[0, 1, 2, 3].map((n) => `<button data-a="count" data-v="${n}" ${clock && n > left.length ? 'disabled' : ''}>${n}</button>`).join('')}</div>
      <div class="actions"><button data-a="undo" ${game.visits.length ? '' : 'disabled'}>Rückgängig</button></div>
    </section>`;
}

function gameView() {
  const game = db.active;
  if (!game) return homeView();
  const state = replay(game);
  if (state.finished) return resultView(game, state);
  const match = game.config.legs > 1 || game.config.sets > 1;
  const sub = MODES[game.mode].training || !match ? '' : ` <small>${game.config.sets > 1 ? `Satz ${state.set}, ` : ''}Leg ${state.leg}</small>`;
  const pad = game.mode === 'cricket' ? cricketPad : game.mode === 'x01' || game.mode === 'highscore' ? sumPad : countPad;
  return `<div class="game ${game.mode}"><header class="bar"><a class="btn quiet" href="#/">Zurück</a><h1>${gameName(game)}${sub}</h1>${callerToggle()}</header>
    ${playerPanels(game, state)}${pad(game, state)}</div>`;
}

const METRICS = {
  x01: [['Legs gewonnen', (p) => p.legsWon], ['3-Dart-Average', (p) => num(average(p.stats))], ['Erste 9 Darts', (p) => num(first9(p.stats))],
    ['Checkout-Quote', (p) => pct(checkoutRate(p.stats))], ['Höchstes Finish', (p) => orDash(p.stats.bestCheckout)], ['Bestes Leg (Darts)', (p) => orDash(p.stats.bestLeg)],
    ['180er', (p) => p.stats.n180], ['140+', (p) => p.stats.n140], ['100+', (p) => p.stats.n100]],
  cricket: [['Legs gewonnen', (p) => p.legsWon], ['Punkte im letzten Leg', (p) => p.points], ['Marks pro Runde', (p) => num(marksPerRound(p.stats), 2)]],
  clock: [['Darts', (p) => p.stats.darts], ['Geschaffte Felder', (p) => `${p.position} von ${CLOCK_TARGETS.length}`], ['Trefferquote', (p) => pct(hitRate(p.stats))]],
  doubles: [['Treffer', (p) => p.stats.hits], ['Trefferquote', (p) => pct(hitRate(p.stats))]],
  highscore: [['Punkte', (p) => p.total], ['3-Dart-Average', (p) => num(average(p.stats))], ['Beste Aufnahme', (p) => p.stats.highVisit], ['180er', (p) => p.stats.n180], ['140+', (p) => p.stats.n140], ['100+', (p) => p.stats.n100]],
};

const statTable = (game, state) => `<div class="scroll"><table><thead><tr><td></td>${state.players.map((p) => `<th scope="col">${esc(playerName(p))}</th>`).join('')}</tr></thead>
  <tbody>${METRICS[game.mode].map(([label, get]) => `<tr><th scope="row">${label}</th>${state.players.map((p) => `<td>${get(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const headline = (state) => (state.winner === null ? 'Unentschieden'
  : state.players.length === 1 ? 'Geschafft!' : `${esc(playerName(state.players[state.winner]))} gewinnt!`);

function resultView(game, state) {
  return `<main class="page result"><p class="hint">${gameName(game)}</p><h1>${headline(state)}</h1>
    ${statTable(game, state)}
    <div class="row"><button data-a="undo">Rückgängig</button><button data-a="done">Startseite</button><button class="primary" data-a="rematch">Nochmal spielen</button></div></main>`;
}

const visitText = (game, { visit }) => {
  if (visit.bust) return 'überworfen';
  if (game.mode === 'cricket') return Object.entries(visit.hits).map(([t, n]) => `${n}× ${targetName(t)}`).join(', ') || 'kein Treffer';
  if (visit.count != null) return plural(visit.count, 'Treffer', 'Treffer');
  return visit.score;
};

function matchView(id) {
  const game = db.games.find((g) => g.id === id);
  if (!game) return statsView();
  const state = replay(game);
  const groups = [];
  for (const entry of state.log) {
    const key = `${entry.set}.${entry.leg}`;
    if (groups.at(-1)?.key !== key) groups.push({ key, set: entry.set, leg: entry.leg, entries: [] });
    groups.at(-1).entries.push(entry);
  }
  const log = groups.map((g) => `${groups.length > 1 ? `<h3>${game.config.sets > 1 ? `Satz ${g.set}, ` : ''}Leg ${g.leg}</h3>` : ''}
    <ol class="log">${g.entries.map((e) => `<li><span>${esc(playerName(game.players[e.player]))}</span><b>${visitText(game, e)}</b>${e.rest != null ? `<span>Rest ${e.rest}</span>` : ''}</li>`).join('')}</ol>`).join('');
  return page(gameName(game), `<p class="hint">${date(game.finishedAt)}</p><h2 class="headline">${headline(state)}</h2>${statTable(game, state)}
    <h2>Aufnahmen</h2>${log}<button class="quiet" data-a="delete-game" data-v="${esc(id)}">Spiel löschen</button>`);
}

function historyList(items) {
  return `<ul class="history">${items.map(({ game, note }) => `<li><a href="#/partie/${encodeURIComponent(game.id)}"><strong>${gameName(game)}</strong>
    <span>${game.players.map((p) => esc(playerName(p))).join(', ')}</span><span>${note}</span><time>${date(game.finishedAt)}</time></a></li>`).join('')}</ul>`;
}

function statsView() {
  const rows = db.players.map((p) => ({ p, s: playerStats(db.games, p.id) })).filter(({ s }) => s.games)
    .sort((a, b) => b.s.games - a.s.games);
  const recent = [...db.games].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 30)
    .map((game) => ({ game, note: headline(replay(game)) }));
  return page('Statistik', `${rows.length ? `<div class="scroll"><table class="people"><thead><tr><th scope="col">Spieler</th><th scope="col">Spiele</th><th scope="col">Average</th><th scope="col">Checkout</th><th scope="col">180er</th></tr></thead><tbody>
      ${rows.map(({ p, s }) => `<tr><th scope="row"><a href="#/spieler/${encodeURIComponent(p.id)}">${esc(p.name)}</a></th><td>${s.games}</td><td>${num(average(s.x01))}</td><td>${pct(checkoutRate(s.x01))}</td><td>${s.x01.n180 + s.highscore.n180}</td></tr>`).join('')}</tbody></table></div>
      <h2>Letzte Spiele</h2>${historyList(recent)}` : '<p>Noch keine beendeten Spiele. Nach dem ersten Spiel stehen hier Average, Checkout-Quote und 180er.</p>'}
    <h2>Sicherung</h2><p class="hint">Alle Daten liegen nur auf diesem Gerät. Mit einer Sicherungsdatei kannst du sie aufheben oder auf ein anderes Gerät übertragen.</p>
    <div class="row"><button data-a="export" ${db.games.length ? '' : 'disabled'}>Datei sichern</button><label class="btn">Datei einlesen<input type="file" accept=".json,application/json" data-change="import"></label></div>`);
}

function playerView(id) {
  const player = db.players.find((p) => p.id === id);
  if (!player) return statsView();
  const s = playerStats(db.games, id);
  const x = s.x01;
  const figure = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const block = (title, figures) => `<h2>${title}</h2><dl class="figures">${figures.join('')}</dl>`;
  return page(esc(player.name), `
    ${block('Alle Spiele', [figure('Gespielt', s.games), figure('Siege gegen andere', `${s.wins} von ${s.matches}`)])}
    ${s.x01Games ? block('501 und 301', [figure('3-Dart-Average', num(average(x))), figure('Checkout-Quote', pct(checkoutRate(x))), figure('180er', x.n180), figure('140+', x.n140), figure('100+', x.n100),
      figure('Erste 9 Darts', num(first9(x))), figure('Höchstes Finish', orDash(x.bestCheckout)), figure('Bestes 501-Leg', x.bestLeg ? `${x.bestLeg} Darts` : '–')]) : ''}
    ${s.cricket.games ? block('Cricket', [figure('Siege', `${s.cricket.wins} von ${s.cricket.games}`), figure('Marks pro Runde', num(marksPerRound(s.cricket), 2))]) : ''}
    ${s.clock.games + s.doubles.games + s.highscore.games ? block('Training', [
      s.clock.games ? figure('Around the Clock, Bestwert', s.clock.best ? `${s.clock.best} Darts` : '–') : '',
      s.doubles.games ? figure('Doppel-Trefferquote', pct(hitRate(s.doubles))) + figure('Meiste Doppel', s.doubles.best) : '',
      s.highscore.games ? figure('Highscore', s.highscore.best) + figure('180er im Highscore', s.highscore.n180) : '']) : ''}
    ${s.history.length ? `<h2>Spielverlauf</h2>${historyList(s.history.map(({ game, won, draw, stats }) => ({
      game,
      note: [game.players.length > 1 ? (draw ? 'Unentschieden' : won ? 'Gewonnen' : 'Verloren') : 'Solo',
        game.mode === 'x01' || game.mode === 'highscore' ? `Ø ${num(average(stats))}` : ''].filter(Boolean).join(', '),
    })))}` : ''}
    <div class="row"><button class="quiet" data-a="rename" data-v="${esc(id)}">Umbenennen</button><button class="quiet" data-a="remove-player" data-v="${esc(id)}">Spieler entfernen</button></div>`);
}

/* ---------- Spielablauf ---------- */

function commit(visit) {
  toastBox.classList.remove('show');
  input = ''; hits = {};
  db.active = addVisit(db.active, visit);
  const state = replay(db.active);
  if (state.finished) db.games.push(db.active);
  persist();
  announce(visitCall, state);
  if (state.event) {
    toast(`${state.event.type === 'set' ? 'Satz' : 'Leg'} für ${playerName(state.players[state.event.player])}`);
  }
  render();
}

function undoLast() {
  if (Object.values(hits).some(Boolean)) { hits = {}; render(); return; }
  if (!db.active?.visits.length) return;
  silence();
  input = '';
  db.games = db.games.filter((g) => g.id !== db.active.id);
  db.active = undo(db.active);
  persist();
  render();
}

const current = () => { const state = replay(db.active); return state.players[state.turn]; };

/** Fragt Darts auf Doppel ab, wenn welche möglich waren. undefined: nicht erfasst, null: abgebrochen. */
async function askDoubles(max) {
  if (!db.active.config.trackDoubles) return undefined;
  if (max <= 0) return 0;
  const buttons = Array.from({ length: max + 1 }, (_, n) => choice(String(n), n, 'pick')).join('');
  const answer = await ask('Darts auf ein Doppel?', `<p>Wie viele Darts dieser Aufnahme gingen auf ein Doppel?</p><div class="row">${buttons}</div><div class="row">${choice('', 'Zurück', 'quiet')}</div>`);
  return answer === null ? null : Number(answer);
}

async function submitBust() {
  const max = maxDartsAtDouble(current().rest, 'bust');
  if (max < 0) return;
  const doubles = await askDoubles(max);
  if (doubles !== null) commit({ score: 0, bust: true, doubles });
}

async function submitFinish(rest) {
  const track = db.active.config.trackDoubles;
  const options = checkoutOptions(rest);
  const body = track
    ? `<p>Wie viele Darts gingen auf ein Doppel, der letzte mitgezählt?</p>${options.map((o) => `<div class="row labelled" data-darts="${o.darts}"><span>Mit ${plural(o.darts, 'Dart', 'Darts')} aus</span>${
      Array.from({ length: o.maxDoubles }, (_, i) => choice(`${o.darts}:${i + 1}`, i + 1, 'pick')).join('')}</div>`).join('')}<p class="hint keyboard">Tastatur: erst die Zahl der Darts, dann die Darts auf Doppel. Esc geht zurück.</p>`
    : `<p>Mit wie vielen Darts?</p><div class="row">${options.map((o) => choice(String(o.darts), o.darts, 'pick')).join('')}</div>`;
  const answer = await ask(`${rest} ausgemacht!`, `${body}<div class="row">${choice('', 'Zurück', 'quiet')}${choice('bust', 'Doch überworfen', 'quiet')}</div>`);
  if (answer === null) return;
  if (answer === 'bust') { submitBust(); return; }
  const [darts, doubles] = answer.split(':').map(Number);
  commit({ score: rest, darts, doubles });
}

async function submitSum() {
  if (input === '') { toast('Summe eintippen. Ohne Treffer: 0.'); return; }
  const score = Number(input);
  if (!isPossibleVisit(score)) {
    input = '';
    render();
    toast(`${score} ist mit drei Darts nicht möglich.`);
    return;
  }
  if (db.active.mode === 'highscore') { commit({ score }); return; }
  const { rest } = current();
  const kind = classifyScore(rest, score);
  if (kind === 'finish') { submitFinish(rest); return; }
  if (kind === 'bust') { toast('Überworfen'); submitBust(); return; }
  const doubles = await askDoubles(maxDartsAtDouble(rest, 'open', score));
  if (doubles !== null) commit({ score, doubles });
}

async function submitCount(count) {
  if (db.active.mode === 'clock') {
    const left = CLOCK_TARGETS.length - current().position;
    if (count > left) return;
    if (count === left && count < 3) {
      const options = [1, 2, 3].filter((n) => n >= count);
      const darts = await ask('Fertig!', `<p>Wie viele Darts hast du in dieser Aufnahme gebraucht?</p><div class="row">${options.map((n) => choice(String(n), n, 'pick')).join('')}</div><div class="row">${choice('', 'Zurück', 'quiet')}</div>`);
      if (darts) commit({ count, darts: Number(darts) });
      return;
    }
  }
  commit({ count });
}

function typeDigit(d) {
  const next = String(Number(input + d));
  if (Number(next) > 180) { toast('Mehr als 180 geht nicht.'); return; }
  input = next;
  render();
}

/** Klärt den Anwurf. Liefert die Spieler mit dem ersten Werfer vorn oder null bei Abbruch. */
async function decideStarter(players, startBy) {
  let first = 0;
  if (startBy === 'bull') {
    const answer = await ask('Ausbullen', `<p>Jeder wirft einen Dart aufs Bull. Wer war am nächsten dran?</p>
      <div class="names">${players.map((p, i) => choice(String(i + 1), `<b>${i + 1}</b><span>${esc(playerName(p))}</span>`, 'pick')).join('')}</div>
      <p class="hint">Bei Gleichstand noch einmal werfen.</p><div class="row">${choice('', 'Zurück', 'quiet')}</div>`);
    if (!answer) return null;
    first = Number(answer) - 1;
  } else if (startBy === 'coin') {
    first = Math.floor(Math.random() * players.length);
    const name = esc(playerName(players[first]));
    if (!await ask('Münzwurf', `<div class="coin" aria-hidden="true">${esc([...playerName(players[first])][0].toUpperCase())}</div>
      <p class="winner">${name} beginnt!</p><div class="row">${choice('yes', 'Spiel starten', 'primary')}</div>`)) return null;
  }
  return [...players.slice(first), ...players.slice(0, first)];
}

function startGame(mode, players, config) {
  input = ''; hits = {};
  db.active = createGame(mode, players, config);
  persist();
  announce(startCall);
  navigator.storage?.persist?.().catch(() => {});
  if (location.hash === '#/spiel') render(); else location.hash = '#/spiel';
}

const ACTIONS = {
  digit: typeDigit,
  back: () => { input = input.slice(0, -1); render(); },
  quick: (v) => { input = v; submitSum(); },
  ok: submitSum,
  bust: submitBust,
  undo: undoLast,
  count: (v) => submitCount(Number(v)),
  hit(t) {
    const next = { ...hits, [t]: (hits[t] ?? 0) + 1 };
    if (!cricketHitsPossible(next)) { toast('Mehr geht mit drei Darts nicht.'); return; }
    hits = next;
    render();
  },
  'cricket-ok': () => commit({ hits }),
  async rematch() {
    const { mode, players, config } = db.active;
    const again = players.length > 1 && ['bull', 'coin'].includes(config.startBy);
    // Selbst gesetzt: Der Anwurf wechselt zum Nächsten.
    const order = again ? await decideStarter(players, config.startBy) : [...players.slice(1), players[0]];
    if (order) startGame(mode, order, config);
  },
  done: () => { db.active = null; persist(); location.hash = '#/'; },
  async caller(v) {
    db.prefs.callerOff = v === 'off';
    if (v !== 'off') db.prefs.caller = v;
    persist();
    render();
    if (v === 'off') { silence(); return; }
    if (v === 'arena') {
      clips.unlock();
      if (await clips.loadClips()) {
        if (arenaOn()) { silence(); clips.play(['gameon']); } // Hörprobe
        return;
      }
      if (!arenaOn()) return; // inzwischen umgeschaltet
      toast('Die Arena-Stimme ließ sich nicht laden. Bis dahin spricht die Systemstimme.');
    }
    const wanted = CALLERS[v].lang;
    const lang = spokenLang(wanted);
    if (v !== 'arena' && lang !== wanted) {
      toast(lang === 'de' ? 'Auf diesem Gerät fehlt eine englische Stimme. Der Caller spricht Deutsch.'
        : 'Auf diesem Gerät fehlt eine deutsche Stimme. Der Caller spricht Englisch.');
    }
    speak(['Game on!'], lang);
  },
  'caller-toggle'() {
    db.prefs.callerOff = callerOn();
    if (db.prefs.callerOff) silence(); else prepareCaller();
    persist();
    render();
  },
  async discard() {
    if (await confirmDialog('Spiel verwerfen?', 'Das laufende Spiel wird gelöscht und zählt nicht für die Statistik.', 'Verwerfen')) {
      db.active = null; persist(); render();
    }
  },
  'toggle-player'(id) {
    if (setup.selected.includes(id)) setup.selected = setup.selected.filter((x) => x !== id);
    else if (setup.selected.length < MAX_PLAYERS) setup.selected.push(id);
    else toast(`Höchstens ${MAX_PLAYERS} Spieler.`);
    render();
  },
  'start-by': (v) => { setup.startBy = v; render(); },
  starter: (id) => { setup.starter = id; render(); },
  step(v) {
    const [key, by] = v.split(':');
    setup[key] = Math.min(15, Math.max(1, setup[key] + Number(by)));
    render();
  },
  async start() {
    if (db.active && !db.active.finishedAt
      && !await confirmDialog('Neues Spiel starten?', 'Es läuft noch ein Spiel. Es wird dabei verworfen.', 'Neu starten')) return;
    const { mode, kind, selected, legs, sets, trackDoubles, startBy, starter } = setup;
    Object.assign(db.prefs, { selected, legs, sets, trackDoubles, startBy });
    let players = selected.map((id) => db.players.find((p) => p.id === id));
    const match = !MODES[mode].training && players.length > 1;
    if (match) {
      const first = startBy === 'set' ? selected.indexOf(starter) : 0;
      players = await decideStarter([...players.slice(first), ...players.slice(0, first)], startBy);
      if (!players) return;
    }
    const config = { legs, sets, ...(match && { startBy }) };
    setup = null;
    startGame(mode, players, mode === 'x01' ? { ...config, start: Number(kind), trackDoubles } : config);
  },
  async 'delete-game'(id) {
    if (!await confirmDialog('Spiel löschen?', 'Es verschwindet auch aus der Statistik.', 'Löschen')) return;
    db.games = db.games.filter((g) => g.id !== id);
    if (db.active?.id === id) db.active = null;
    persist();
    location.hash = '#/statistik';
  },
  async rename(id) {
    const player = db.players.find((p) => p.id === id);
    const ok = await ask('Umbenennen', `<input id="rename" maxlength="20" autocomplete="off" aria-label="Neuer Name" value="${esc(player.name)}"><div class="row"><button type="button" data-a="cancel">Abbrechen</button>${choice('yes', 'Speichern', 'primary')}</div>`);
    const name = dialog.querySelector('#rename').value.trim();
    if (!ok || !name) return;
    if (nameTaken(name, id)) { toast(`${name} gibt es schon.`); return; }
    player.name = name;
    persist(); render();
  },
  cancel: () => dialog.close(''),
  async 'remove-player'(id) {
    if (!await confirmDialog('Spieler entfernen?', 'Die Spiele bleiben im Verlauf, die Auswertung dieses Spielers verschwindet.', 'Entfernen')) return;
    db.players = db.players.filter((p) => p.id !== id);
    setup = null;
    persist();
    location.hash = '#/statistik';
  },
  export() {
    const url = URL.createObjectURL(new Blob([exportData(db)], { type: 'application/json' }));
    const day = new Date().toLocaleDateString('sv-SE');
    Object.assign(document.createElement('a'), { href: url, download: `darts-counter-${day}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },
  async install() {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    render();
  },
};

const nameTaken = (name, exceptId) => db.players.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());

/* ---------- Rahmen ---------- */

let lastRoute = null;
function render() {
  const route = location.hash.slice(2);
  const [view, arg = ''] = route.split('/').map((part) => { try { return decodeURIComponent(part); } catch { return ''; } });
  const views = { neu: setupView, spiel: gameView, statistik: statsView, spieler: playerView, partie: matchView };
  const { a, v } = document.activeElement?.dataset ?? {};
  root.innerHTML = (views[view] ?? homeView)(arg);
  if (a) [...root.querySelectorAll(`[data-a="${a}"]`)].find((el) => el.dataset.v === v)?.focus({ preventScroll: true });
  if (route !== lastRoute) { scrollTo(0, 0); lastRoute = route; }
  updateWakeLock();
}

// Bildschirm bleibt während eines Spiels an.
let wakeLock = null;
let wakePending = false;
async function updateWakeLock() {
  const wanted = () => Boolean(root.querySelector('.game')) && document.visibilityState === 'visible';
  if (!wanted()) { wakeLock?.release(); wakeLock = null; return; }
  if (wakePending || (wakeLock && !wakeLock.released) || !navigator.wakeLock) return;
  wakePending = true;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { wakeLock = null; }
  wakePending = false;
  if (wakeLock && !wanted()) { wakeLock.release(); wakeLock = null; }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (e.detail > 0) el.blur(); // sonst löst Enter nach einem Mausklick dieselbe Taste erneut aus
  ACTIONS[el.dataset.a]?.(el.dataset.v);
});

document.addEventListener('submit', (e) => {
  if (e.target.dataset.form !== 'add-player') return;
  e.preventDefault();
  const name = e.target.elements.name.value.trim();
  if (!name) return;
  if (nameTaken(name)) { toast(`${name} gibt es schon.`); return; }
  const player = { id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name };
  db.players.push(player);
  if (setup.selected.length < MAX_PLAYERS) setup.selected.push(player.id);
  persist();
  render();
  document.getElementById('new-player')?.focus();
});

document.addEventListener('change', async (e) => {
  const kind = e.target.dataset?.change;
  if (kind === 'track') setup.trackDoubles = e.target.checked;
  if (kind === 'import' && e.target.files[0]) {
    try {
      const added = importData(db, await e.target.files[0].text());
      persist();
      render();
      toast(added ? `${plural(added, 'Spiel', 'Spiele')} hinzugefügt.` : 'Alles aus der Datei war schon da.');
    } catch { toast('Diese Datei ist keine Sicherung vom Darts Counter.'); }
  }
});

document.addEventListener('keydown', (e) => {
  const mode = root.querySelector('.game') && !dialog.open ? db.active?.mode : null;
  if (!mode || e.altKey) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === 'z' && !e.repeat) { e.preventDefault(); undoLast(); }
    return;
  }
  const sum = mode === 'x01' || mode === 'highscore';
  if (e.key === 'Enter' && !e.repeat && !document.activeElement?.closest('button, a')) {
    if (sum) { e.preventDefault(); submitSum(); } else if (mode === 'cricket') { e.preventDefault(); commit({ hits }); }
  } else if (/^\d$/.test(e.key) && !e.repeat) {
    if (sum) typeDigit(e.key); else if (mode !== 'cricket' && Number(e.key) <= 3) submitCount(Number(e.key));
  } else if (e.key === 'Backspace' && sum) { e.preventDefault(); ACTIONS.back(); }
});

// Abfragen mit Zifferntasten beantworten. Beim Checkout zuerst die Darts, dann die Darts auf Doppel.
dialog.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; } // gehaltenes Enter soll nichts auswählen
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !dialog.querySelector('.pick')) return;
  const rows = [...dialog.querySelectorAll('[data-darts]')];
  const chosen = rows.find((row) => row.classList.contains('chosen'));
  if (e.key === 'Backspace' && chosen) { e.preventDefault(); chosen.classList.remove('chosen'); return; }
  if (!/^\d$/.test(e.key)) return;
  e.preventDefault();
  if (rows.length && !chosen) {
    const row = rows.find((r) => r.dataset.darts === e.key);
    const picks = row?.querySelectorAll('.pick') ?? [];
    if (picks.length === 1) picks[0].click();
    else if (row) { row.classList.add('chosen'); picks[0].focus(); }
    return;
  }
  const value = chosen ? `${chosen.dataset.darts}:${e.key}` : e.key;
  [...dialog.querySelectorAll('.pick')].find((b) => b.value === value)?.click();
});

addEventListener('hashchange', () => {
  if (dialog.open) dialog.close('');
  if (!location.hash.startsWith('#/neu')) setup = null;
  input = ''; hits = {};
  render();
});
document.addEventListener('visibilitychange', updateWakeLock);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (root.querySelector('.home')) render(); });
addEventListener('appinstalled', () => { installPrompt = null; render(); });

// Browser geben den Ton erst nach einer Eingabe frei, iOS nach jeder Unterbrechung erneut.
for (const type of ['pointerup', 'keydown']) {
  document.addEventListener(type, () => { if (arenaOn()) clips.unlock(); }, { capture: true, passive: true });
}

render();
prepareCaller();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
