import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const pathInRepo = path => new URL(path, new URL('../', import.meta.url));
const index = pathInRepo('index.html');
const html = await readFile(index, 'utf8');
let stamped = html;
for (const path of ['assets/app.css', 'assets/app.js', 'assets/street-scene.js']) {
  const version = createHash('sha256').update(await readFile(pathInRepo(path))).digest('hex').slice(0, 10);
  const href = new RegExp(`${path.replace('.', '\\\\.')}([?]v=[a-z0-9-]+)?`, 'g');
  stamped = stamped.replace(href, `${path}?v=${version}`);
}
if (stamped !== html) await writeFile(index, stamped);
console.log('Updated content-based asset versions.');
