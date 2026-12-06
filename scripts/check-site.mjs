import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { columns, rows, districtSize, initialMap, recombine } from '../assets/districts.js';

const pathInRepo = path => new URL(path, new URL('../', import.meta.url));
const html = await readFile(pathInRepo('index.html'), 'utf8');
const css = await readFile(pathInRepo('assets/app.css'), 'utf8');
const localAssets = new Set(
  Array.from(html.matchAll(/\bassets\/[\w./-]+\.(?:css|html|js|pdf|svg|webp)/g), match => match[0]),
);
for (const match of css.matchAll(/url\("(fonts\/[\w./-]+\.woff2)"\)/g)) {
  localAssets.add(`assets/${match[1]}`);
}
await Promise.all(Array.from(localAssets, path => access(pathInRepo(path))));

const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), match => match[1]);
assert.equal(new Set(ids).size, ids.length, 'Element IDs must be unique');
for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
  assert(ids.includes(id), `Missing anchor target #${id}`);
}
assert.equal(Array.from(html.matchAll(/<article class="case-study"/g)).length, 4);
assert.match(html, /id="district-map"/);
assert.ok(localAssets.has('assets/atlas/terrain-desktop.webp'));
assert.ok(localAssets.has('assets/atlas/terrain-mobile.webp'));
assert.ok(html.includes('mailto:bakhramova.b@northeastern.edu'));
assert.ok(html.includes('href="assets/resume.pdf" download'));
assert.ok(!html.includes('[CHECK]'));

const pdf = await readFile(pathInRepo('assets/resume.pdf'));
assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', 'Résumé must be a real PDF');
let map = initialMap();
for (let attempt = 0; attempt < 100; attempt++) {
  const districts = new Map();
  map.forEach((district, cell) => {
    if (!districts.has(district)) districts.set(district, []);
    districts.get(district).push(cell);
  });
  assert.equal(districts.size, columns * rows / districtSize);
  for (const [district, cells] of districts) {
    assert.equal(cells.length, districtSize);
    const reached = new Set([cells[0]]);
    for (const cell of reached) {
      const x = cell % columns;
      const y = Math.floor(cell / columns);
      if (x > 0 && map[cell - 1] === district) reached.add(cell - 1);
      if (x < columns - 1 && map[cell + 1] === district) reached.add(cell + 1);
      if (y > 0 && map[cell - columns] === district) reached.add(cell - columns);
      if (y < rows - 1 && map[cell + columns] === district) reached.add(cell + columns);
    }
    assert.equal(reached.size, districtSize, `District ${district} must be connected`);
  }
  map = recombine(map, attempt % map.length);
}
console.log('Verified equal precinct counts and district connectivity across 100 map draws.');
console.log(`Verified ${ids.length} anchors and ${localAssets.size} local assets.`);
