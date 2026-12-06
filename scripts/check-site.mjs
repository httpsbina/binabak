import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { columns, rows, districtSize, initialMap, recombine } from '../assets/districts.js';

const pathInRepo = path => new URL(path, new URL('../', import.meta.url));
const html = await readFile(pathInRepo('index.html'), 'utf8');
const caseSlugs = ['gerrymander-detector', 'common-senses', 'tbca', 'husky-marketplace'];
const sitePages = new Map([['index.html', html]]);
for (const slug of caseSlugs) {
  const path = `projects/${slug}/index.html`;
  const contents = await readFile(pathInRepo(path), 'utf8');
  assert.match(html, new RegExp(`href="projects/${slug}/"`));
  assert(contents.includes(`class="case-study" id="${slug}"`));
  sitePages.set(path, contents);
}
const css = await readFile(pathInRepo('assets/app.css'), 'utf8');
const localAssets = new Set(
  Array.from([...sitePages.values()].join('\n').matchAll(/\bassets\/[\w./-]+\.(?:css|html|js|pdf|svg|webp)/g), match => match[0]),
);
for (const match of css.matchAll(/url\("(fonts\/[\w./-]+\.woff2)"\)/g)) {
  localAssets.add(`assets/${match[1]}`);
}
await Promise.all(Array.from(localAssets, path => access(pathInRepo(path))));

for (const [path, content] of sitePages) {
  const ids = Array.from(content.matchAll(/\sid="([^"]+)"/g), match => match[1]);
  assert.equal(new Set(ids).size, ids.length, `Element IDs must be unique on ${path}`);
  assert.equal(Array.from(content.matchAll(/<h1\b/g)).length, 1, `Expected one h1 on ${path}`);
  assert.equal(Array.from(content.matchAll(/href="(?:\.\.\/)*assets\/resume\.pdf"/g)).length, 1);
  for (const [, href] of content.matchAll(/href="([^"]+)"/g)) {
    const target = new URL(href, pathInRepo(path));
    if (target.protocol !== 'file:') continue;
    if (target.pathname.endsWith('/')) target.pathname += 'index.html';
    await access(target);
    if (target.hash) {
      const targetContent = await readFile(target, 'utf8');
      assert(targetContent.includes(`id="${target.hash.slice(1)}"`), `Missing target for ${href} from ${path}`);
    }
  }
}
const districtPage = sitePages.get('projects/gerrymander-detector/index.html');
assert.match(districtPage, /id="vote-map"/);
const marksIn = content => [...content.matchAll(/<(?:circle|rect) [^>]+ data-group="[OT]"[^>]*\/>/g)]
  .map(match => match[0].replace(/ data-(?:row|col)="\d+"/g, ''));
assert.deepEqual(marksIn(html), marksIn(districtPage), 'The preview must use the same voter positions as the case study');
assert.match(html, /<h1 id="name">Binafsha Bakhramova<\/h1>/);
const voters = Array.from(districtPage.matchAll(/data-group="([OT])" data-row="(\d)" data-col="(\d)"/g),
  ([, group, row, col]) => ({ group, row: Number(row), col: Number(col) }));
assert.equal(voters.length, 36);
assert.equal(new Set(voters.map(voter => 6 * voter.row + voter.col)).size, 36);
assert.equal(voters.filter(voter => voter.group === 'O').length, 18);
for (const [axis, expected] of [['col', 1], ['row', 2]]) {
  let orangeWins = 0;
  for (let district = 0; district < 3; district++) {
    const districtVoters = voters.filter(voter => Math.floor(voter[axis] / 2) === district);
    assert.equal(districtVoters.length, 12);
    if (districtVoters.filter(voter => voter.group === 'O').length > 6) orangeWins++;
  }
  assert.equal(orangeWins, expected);
}
console.log('Verified fixed voters, equal district sizes, and both example outcomes.');
assert.ok(!/Selected work|Plate \d+/i.test(html));
assert.ok(html.includes('mailto:bakhramova.b@northeastern.edu'));
assert.doesNotMatch(html, /Detecting geometry|Draw a map|Show changes|Explore projects/);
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
console.log(`Verified navigation across ${sitePages.size} pages and ${localAssets.size} local assets.`);
