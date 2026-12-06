import { columns, initialMap, recombine, rows } from './districts.js';
import { mapGraphic, updateGraphic } from './geometry.js';

const svg = document.getElementById('district-map');
const tray = document.querySelector('.map-tray');
const count = document.getElementById('map-count');
const detail = document.getElementById('map-detail');
const status = document.getElementById('map-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const controls = Object.fromEntries(Array.from(document.querySelectorAll('.geometry [data-map]'), button => [button.dataset.map, button]));

let history = [initialMap()];
let position = 0;
let comparing = false;
let cursor = 0;
let highlighted = -1;

svg.innerHTML = mapGraphic(history[0]);
const precincts = Array.from(svg.querySelectorAll('[data-cell]'));

function inspect(cell, announce = false) {
  if (cell === highlighted && !announce) return;
  const district = history[position][cell];
  highlighted = cell;
  precincts.forEach((precinct, index) => {
    precinct.classList.toggle('district-hover', district !== undefined && history[position][index] === district);
    precinct.classList.toggle('precinct-hover', index === cell);
  });

  const inspected = district === undefined
    ? 'Choose a district to redraw it with a neighbor.'
    : `District ${'ABCDEF'[district]} / 36 precincts`;
  const predecessor = history[position - 1];
  const changed = predecessor && history[position].filter((value, index) => value !== predecessor[index]).length;
  detail.textContent = comparing && predecessor ? `${changed} precincts changed districts.` : inspected;
  if (announce && district !== undefined) {
    status.textContent = `${inspected}. Row ${Math.floor(cell / columns) + 1}, column ${cell % columns + 1}.`;
  }
}

function showMap(message, animate = false) {
  const map = history[position];
  const predecessor = history[position - 1];
  count.value = `Map ${position + 1} of ${history.length}`;
  controls.undo.disabled = position === 0;
  controls.redo.disabled = position === history.length - 1;
  controls.compare.disabled = history.length < 2;
  controls.reset.disabled = history.length < 2;
  controls.compare.setAttribute('aria-pressed', String(comparing));
  updateGraphic(svg, map);
  const lastHighlight = highlighted;
  highlighted = -2;
  inspect(lastHighlight);

  for (const animation of svg.getAnimations({ subtree: true })) animation.cancel();
  precincts.forEach((precinct, index) => {
    const changed = predecessor && map[index] !== predecessor[index];
    precinct.classList.toggle('precinct-changed', Boolean(comparing && changed));
    if (changed && animate && !reducedMotion.matches) {
      precinct.animate([{ opacity: .74 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    }
  });

  if (message) status.textContent = message;
}

function draw(cell, animate) {
  const current = history[position];
  const next = recombine(current, cell);
  if (next === current) {
    status.textContent = 'This draw kept the same boundaries. Try another.';
    detail.textContent = status.textContent;
    return;
  }

  history = [...history.slice(0, position + 1), next];
  position++;
  showMap(`Drew map ${position + 1}.`, animate);
}

controls.draw.addEventListener('click', event => {
  draw(Math.floor(Math.random() * precincts.length), event.detail > 0);
});
controls.undo.addEventListener('click', () => {
  position--;
  showMap(`Returned to map ${position + 1}.`);
  if (controls.undo.disabled) controls.redo.focus({ preventScroll: true });
});
controls.redo.addEventListener('click', () => {
  position++;
  showMap(`Returned to map ${position + 1}.`);
  if (controls.redo.disabled) controls.undo.focus({ preventScroll: true });
});
controls.compare.addEventListener('click', () => {
  comparing = !comparing;
  showMap(comparing && !position ? 'The starting map has no previous map to compare.' : '');
  if (comparing && position) status.textContent = detail.textContent;
});
controls.reset.addEventListener('click', () => {
  history = [history[0]];
  position = 0;
  comparing = false;
  showMap('Restored the starting map.');
  controls.draw.focus({ preventScroll: true });
});

function targetCell(target) {
  const cell = target.closest('[data-cell]');
  return cell ? Number(cell.dataset.cell) : -1;
}

svg.addEventListener('pointermove', event => {
  if (event.pointerType !== 'touch') inspect(targetCell(event.target));
});
svg.addEventListener('pointerleave', () => inspect(-1));
svg.addEventListener('click', event => {
  const cell = targetCell(event.target);
  if (cell < 0) return;
  cursor = cell;
  inspect(cell);
  draw(cell, event.detail > 0);
});
svg.addEventListener('focus', () => inspect(cursor, true));
svg.addEventListener('blur', () => inspect(-1));
const movement = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
svg.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    draw(cursor, false);
    return;
  }
  const offset = movement[event.key];
  if (!offset) return;
  event.preventDefault();
  const x = Math.min(columns - 1, Math.max(0, cursor % columns + offset[0]));
  const y = Math.min(rows - 1, Math.max(0, Math.floor(cursor / columns) + offset[1]));
  cursor = y * columns + x;
  inspect(cursor, true);
});

svg.removeAttribute('hidden');
document.querySelector('.map-still').hidden = true;
controls.draw.hidden = false;
tray.hidden = false;
