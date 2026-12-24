// Zeichnet die Dartscheibe als SVG.
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export function boardSvg() {
  const at = (r, deg) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  const ring = (r1, r2, i) => {
    const a = i * 18 - 9;
    return `M${at(r1, a)}L${at(r2, a)}A${r2} ${r2} 0 0 1 ${at(r2, a + 18)}L${at(r1, a + 18)}A${r1} ${r1} 0 0 0 ${at(r1, a)}Z`;
  };
  const fields = ORDER.map((n, i) => {
    const dark = i % 2 === 0;
    const single = dark ? '#17140f' : '#f0dfb8';
    const multi = dark ? '#d3232f' : '#0e8a55';
    const [x, y] = at(94, i * 18).split(' ');
    return `<path fill="${single}" d="${ring(8, 82, i)}"/><path fill="${multi}" d="${ring(48, 53, i)}${ring(77, 82, i)}"/>`
      + `<text x="${x}" y="${y}" dy=".35em">${n}</text>`;
  }).join('');
  return `<svg class="board" viewBox="-104 -104 208 208" aria-hidden="true"><circle r="103" fill="#17140f"/>`
    + `<g stroke="#b9b3a4" stroke-width=".5">${fields}</g>`
    + '<circle r="8" fill="#0e8a55" stroke="#b9b3a4" stroke-width=".5"/><circle r="3.6" fill="#d3232f" stroke="#b9b3a4" stroke-width=".5"/></svg>';
}
