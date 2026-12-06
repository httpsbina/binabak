import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const pathInRepo = path => new URL(path, new URL('../', import.meta.url));
const scripts = ['app.js', 'street-scene.js', 'district-demo.js', 'photo-viewer.js', 'project-previews.js'];
const assets = new Map();
for (const path of ['app.css', ...scripts].map(name => `assets/${name}`)) {
  const version = createHash('sha256').update(await readFile(pathInRepo(path))).digest('hex').slice(0, 10);
  assets.set(path, `${path}?v=${version}`);
}
const projectDirectories = await readdir(pathInRepo('projects/'), { withFileTypes: true });
const pages = ['index.html', ...projectDirectories.filter(entry => entry.isDirectory()).map(entry => `projects/${entry.name}/index.html`)];
for (const page of pages) {
  const file = pathInRepo(page);
  const html = await readFile(file, 'utf8');
  const stamped = html.replace(/\bassets\/[\w.-]+\.(?:css|js)(?:\?v=[a-z0-9-]+)?(?=")/g,
    href => assets.get(href.split('?')[0]) ?? href);
  if (stamped !== html) await writeFile(file, stamped);
}
console.log('Updated content-based asset versions.');
