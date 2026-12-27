// Aufgenommene Ansagen. caller.bin enthält alle MP3-Bausteine hintereinander,
// caller.json sagt, wo jeder liegt: { Schlüssel: [Beginn, Länge] } in Byte.

const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
export const supported = Boolean(Context);

const OVERLAP = 0.3; // der Hall eines Bausteins klingt unter dem nächsten aus
let ctx;
let index = null;
let data = null;
let loading = null;
let playing = [];
let turn = 0; // zählt Ansagen, damit eine überholte nach dem Dekodieren nicht mehr startet

export const ready = () => Boolean(data);
export const has = (key) => Boolean(index && Object.hasOwn(index, key));

/** Lädt die Aufnahmen. Liefert false, wenn das nicht geht; ein späterer Aufruf versucht es erneut. */
export function loadClips() {
  if (!supported) return Promise.resolve(false);
  loading ??= (async () => {
    try {
      const get = async (name) => {
        const url = new URL(`../audio/${name}`, import.meta.url);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        // Hier statt in sw.js: Ein abgebrochener Download soll nicht die Installation der App verhindern.
        globalThis.caches?.open('darts-counter').then((c) => c.put(url, res.clone())).catch(() => {});
        return res.clone();
      };
      const [json, bin] = await Promise.all([get('caller.json').then((r) => r.json()), get('caller.bin').then((r) => r.arrayBuffer())]);
      // Nach einem Update können kurz Dateien verschiedener Fassungen zusammentreffen.
      if (Object.values(json).reduce((sum, [, length]) => sum + length, 0) !== bin.byteLength) throw new Error('Aufnahmen passen nicht zusammen');
      index = json;
      data = bin;
      return true;
    } catch {
      loading = null;
      return false;
    }
  })();
  return loading;
}

/** Muss in einer Berührung oder einem Tastendruck laufen, sonst bleibt der Ton gesperrt. */
export function unlock() {
  if (!supported) return;
  ctx ??= new Context();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function stop() {
  turn++;
  for (const { source, gain } of playing) {
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    source.stop(ctx.currentTime + 0.12);
  }
  playing = [];
}

/** Spielt Bausteine lückenlos nacheinander. Liefert false, wenn die Aufnahmen nicht spielbar sind. */
export async function play(keys) {
  stop();
  const mine = turn;
  try {
    unlock();
    const buffers = await Promise.all(keys.map((key) => {
      const [start, length] = index[key];
      return ctx.decodeAudioData(data.slice(start, start + length));
    }));
    if (mine !== turn) return true;
    let at = ctx.currentTime + 0.03;
    for (const buffer of buffers) {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.connect(gain).connect(ctx.destination);
      source.start(at);
      playing.push({ source, gain });
      at += Math.max(0.1, buffer.duration - OVERLAP);
    }
    return true;
  } catch {
    return mine !== turn;
  }
}
