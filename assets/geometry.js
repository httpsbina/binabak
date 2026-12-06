import { boundaries, columns, rows } from './districts.js';

export const viewBox = '0 0 720 505';

const fills = ['#857136', '#9c542f', '#396a62', '#85564e', '#6d6288', '#54704d'];

function point(x, y) {
  const u = x / columns;
  const v = y / rows;
  const wave = Math.sin(x * 1.63 + y * .6) * Math.sin(y * 1.1 + x * .34);
  return [
    Math.round(42 + x * 35 + Math.sin(v * Math.PI * 2.6 + u * 2.3) * (13 + Math.abs(u - .5) * 22) + wave * 8),
    Math.round(43 + y * 33 + Math.cos(u * Math.PI * 2.5 - v * 2.8) * (15 + Math.abs(v - .5) * 16) + wave * 7),
  ];
}

const corners = Array.from({ length: rows + 1 }, (_, y) =>
  Array.from({ length: columns + 1 }, (_, x) => point(x, y)));

const cells = Array.from({ length: columns * rows }, (_, cell) => {
  const x = cell % columns;
  const y = Math.floor(cell / columns);
  const ring = [corners[y][x], corners[y][x + 1], corners[y + 1][x + 1], corners[y + 1][x]];
  const center = [0, 1].map(axis => ring.reduce((sum, vertex) => sum + vertex[axis], 0) / 4);
  return { outline: 'M' + ring.map(vertex => vertex.join(',')).join('L') + 'Z', center };
});

const pageOutline = [
  ...corners[0],
  ...corners.slice(1).map(row => row[columns]),
  ...corners[rows].slice(0, columns).reverse(),
  ...corners.slice(1, rows).reverse().map(row => row[0]),
];

function districtOutline(map) {
  return boundaries(map).map(([x, y, toX, toY]) => `M${corners[y][x]}L${corners[toY][toX]}`).join('');
}

function districtLabels(map) {
  return fills.map((_, district) => {
    const members = cells.filter((_, cell) => map[cell] === district);
    const center = [0, 1].map(axis => members.reduce((sum, cell) => sum + cell.center[axis], 0) / members.length);
    const closest = members.reduce((best, cell) => {
      const distance = item => Math.hypot(item.center[0] - center[0], item.center[1] - center[1]);
      return distance(cell) < distance(best) ? cell : best;
    });
    return `<g transform="translate(${closest.center.join(' ')})"><circle r="12"/><text y=".5">${'ABCDEF'[district]}</text></g>`;
  }).join('');
}

const contours = Array.from({ length: 12 }, (_, ring) => {
  const radius = 158 + ring * 14;
  return 'M' + Array.from({ length: 73 }, (_, step) => {
    const angle = step / 72 * Math.PI * 2;
    const swell = radius + Math.cos(angle * 3 + ring * .12) * 22 + Math.sin(angle * 5 + .4) * 6;
    return [
      Math.round(357 + Math.cos(angle) * swell * 1.35),
      Math.round(252 + Math.sin(angle) * swell * .97),
    ].join(',');
  }).join('L') + 'Z';
});

export function mapGraphic(map) {
  const precincts = cells.map(({ outline }, cell) =>
    `<path data-cell="${cell}" d="${outline}" fill="${fills[map[cell]]}"/>`).join('');
  return `<g fill="none" stroke="#819b82" stroke-opacity=".20" pointer-events="none">
    ${contours.map(d => `<path d="${d}"/>`).join('')}
    <path d="M11 32V13H32M688 13h21v19M11 473v19h21M688 492h21v-19"
      stroke="#b2b9a1" stroke-opacity=".67"/>
  </g>
  <g class="precincts" stroke="#181f18" stroke-opacity=".52" stroke-width=".8">${precincts}</g>
  <path class="map-border" d="M${pageOutline.join('L')}Z${districtOutline(map)}"
    fill="none" stroke="#e9d8aa" stroke-width="2.2" stroke-linejoin="round" pointer-events="none"/>
  <g class="district-labels" fill="#19211b" stroke="#dfcf9f" stroke-width=".8" pointer-events="none"
    font-family="monospace" font-size="13" text-anchor="middle" dominant-baseline="central">
    ${districtLabels(map)}
  </g>`;
}

export function updateGraphic(svg, map) {
  svg.querySelectorAll('[data-cell]').forEach((element, cell) => {
    element.setAttribute('fill', fills[map[cell]]);
  });
  svg.querySelector('.map-border').setAttribute('d', `M${pageOutline.join('L')}Z${districtOutline(map)}`);
  svg.querySelector('.district-labels').innerHTML = districtLabels(map);
}
