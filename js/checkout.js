// Regeln rund um Aufnahmen und Double Out.

const T = (n) => ({ label: `T${n}`, value: n * 3, double: false });
const D = (n) => ({ label: `D${n}`, value: n * 2, double: true });
const S = (n) => ({ label: `${n}`, value: n, double: false });
const BULL = { label: 'Bull', value: 50, double: true };
const OUTER = { label: '25', value: 25, double: false };

const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);
const DARTS = [...NUMBERS.flatMap((n) => [S(n), D(n), T(n)]), OUTER, BULL];
const VALUES = [...new Set([0, ...DARTS.map((d) => d.value)])];

const isDoubleOut = (rest) => rest === 50 || (rest > 0 && rest <= 40 && rest % 2 === 0);

const visitTotals = new Set();
for (const a of VALUES) for (const b of VALUES) for (const c of VALUES) visitTotals.add(a + b + c);

/** Kann man mit drei Darts genau diese Summe werfen? */
export const isPossibleVisit = (score) => visitTotals.has(score);

/**
 * Wie viele Darts einer Aufnahme können höchstens auf ein Doppel gegangen sein?
 * outcome: 'open' (score geworfen, weiter), 'finish' (ausgemacht), 'bust' (überworfen).
 * Liefert -1, wenn der Ausgang mit dieser Anzahl Darts gar nicht möglich ist.
 */
export function maxDartsAtDouble(rest, outcome, score = 0, darts = 3) {
  const target = rest - score;
  const search = (current, left) => {
    if (left === 0) return outcome === 'open' && current === target ? 0 : -1;
    const attempt = isDoubleOut(current) ? 1 : 0;
    let best = -1;
    for (const value of VALUES) {
      const next = current - value;
      let result = -1;
      if (next === 0 && attempt && outcome === 'finish') {
        result = left === 1 ? 0 : -1;
      } else if (next < 2) {
        // Ein Doppel zum Ausmachen ist kein Überwerfen, die einfache Zahl mit gleichem Wert schon.
        const single = value <= 20 || value === 25 || (value % 3 === 0 && value <= 60);
        if (outcome === 'bust' && (next !== 0 || single)) result = 0;
      } else if (outcome !== 'open' || next >= target) {
        result = search(next, left - 1);
      }
      if (result >= 0) best = Math.max(best, result + attempt);
    }
    return best;
  };
  return search(rest, darts);
}

const memo = new Map();
/** Mögliche Checkouts: [{ darts, maxDoubles }], leer wenn die Punktzahl nicht auszumachen ist. */
export function checkoutOptions(rest) {
  if (rest > 170 || rest < 2) return [];
  if (!memo.has(rest)) {
    memo.set(rest, [1, 2, 3]
      .map((darts) => ({ darts, maxDoubles: maxDartsAtDouble(rest, 'finish', 0, darts) }))
      .filter((o) => o.maxDoubles > 0));
  }
  return memo.get(rest);
}

const ROUTES = `
170 T20 T20 Bull|167 T20 T19 Bull|164 T20 T18 Bull|161 T20 T17 Bull|160 T20 T20 D20|158 T20 T20 D19
157 T20 T19 D20|156 T20 T20 D18|155 T20 T19 D19|154 T20 T18 D20|153 T20 T19 D18|152 T20 T20 D16
151 T20 T17 D20|150 T20 T18 D18|149 T20 T19 D16|148 T20 T20 D14|147 T20 T17 D18|146 T20 T18 D16
145 T20 T15 D20|144 T20 T20 D12|143 T20 T17 D16|142 T20 T14 D20|141 T20 T19 D12|140 T20 T20 D10
139 T20 T13 D20|138 T20 T18 D12|137 T20 T19 D10|136 T20 T20 D8|135 T20 T17 D12|134 T20 T14 D16
133 T20 T19 D8|132 T20 T16 D12|131 T20 T13 D16|130 T20 T18 D8|129 T19 T16 D12|128 T18 T14 D16
127 T20 T17 D8|126 T19 T19 D6|125 T20 T15 D10|124 T20 T16 D8|123 T19 T16 D9|122 T18 T18 D7
121 T20 T11 D14|120 T20 20 D20|119 T19 T12 D13|118 T20 18 D20|117 T20 17 D20|116 T20 16 D20
115 T20 15 D20|114 T20 14 D20|113 T20 13 D20|112 T20 12 D20|111 T20 19 D16|110 T20 10 D20
109 T20 9 D20|108 T20 16 D16|107 T19 18 D16|106 T20 6 D20|105 T20 13 D16|104 T18 18 D16
103 T19 6 D20|102 T20 10 D16|101 T17 10 D20|100 T20 D20|99 T19 10 D16|98 T20 D19|97 T19 D20
96 T20 D18|95 T19 D19|94 T18 D20|93 T19 D18|92 T20 D16|91 T17 D20|90 T18 D18|89 T19 D16|88 T20 D14
87 T17 D18|86 T18 D16|85 T15 D20|84 T20 D12|83 T17 D16|82 T14 D20|81 T19 D12|80 T20 D10|79 T13 D20
78 T18 D12|77 T19 D10|76 T20 D8|75 T17 D12|74 T14 D16|73 T19 D8|72 T16 D12|71 T13 D16|70 T18 D8
69 T19 D6|68 T16 D10|67 T17 D8|66 T10 D18|65 T15 D10|64 T16 D8|63 T13 D12|62 T10 D16|61 T15 D8
60 20 D20|59 19 D20|58 18 D20|57 17 D20|56 16 D20|55 15 D20|54 14 D20|53 13 D20|52 12 D20|51 11 D20
50 10 D20|49 9 D20|48 16 D16|47 15 D16|46 14 D16|45 13 D16|44 12 D16|43 11 D16|42 10 D16|41 9 D16`;

const routes = new Map(ROUTES.trim().split(/[|\n]/).map((line) => {
  const [rest, ...darts] = line.split(' ');
  return [Number(rest), darts];
}));
for (let n = 2; n <= 40; n += 2) routes.set(n, [`D${n / 2}`]);
for (let n = 3; n <= 39; n += 2) {
  const double = [32, 16, 8, 4, 2].find((d) => d < n);
  routes.set(n, [`${n - double}`, `D${double / 2}`]);
}

/** Empfohlener Weg, z. B. ['T20', 'D20'], oder null. */
export const suggestCheckout = (rest) => routes.get(rest) ?? null;
