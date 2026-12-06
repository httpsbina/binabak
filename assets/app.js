import { initialMap, recombine } from './districts.js';
import { createTerrain } from './terrain.js';

const canvas = document.getElementById('district-map');
const hero = document.getElementById('home');
const drawButton = document.querySelector('.map-draw');
const pauseButton = document.querySelector('.map-pause');
const instructions = document.querySelector('.map-instructions');
const count = document.getElementById('map-count');
const status = document.getElementById('map-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let districts = initialMap();
const terrain = createTerrain(canvas, districts);
let mapsDrawn = 1;
let lastCell = -1;
let lastDraw = -Infinity;
let paused = false;
let onScreen = false;
let animation = 0;
let lastFrame = -Infinity;
let clock = 0;
let lastTick;

function drawFrame(now) {
  animation = 0;
  if (canvas.hidden || paused || !onScreen || document.hidden) return;
  if (now - lastFrame >= 1000 / 30) {
    if (lastTick !== undefined) clock += Math.min(now - lastTick, 65);
    lastTick = now;
    terrain.render(clock);
    lastFrame = now;
  }
  scheduleFrame();
}

function scheduleFrame() {
  if (!animation && !paused && onScreen && !canvas.hidden && !document.hidden) {
    animation = requestAnimationFrame(drawFrame);
  }
}

function stopFrame() {
  cancelAnimationFrame(animation);
  animation = 0;
  lastTick = undefined;
}

function redrawAt(cell, announce = false) {
  if (canvas.hidden || cell < 0) return;
  const next = recombine(districts, cell);
  if (next === districts) {
    if (announce) {
      status.classList.remove('sr-only');
      status.textContent = 'This redraw kept the current boundaries. Try another.';
    }
    return;
  }
  districts = next;
  mapsDrawn++;
  count.value = mapsDrawn.toString();
  status.classList.add('sr-only');
  if (announce) status.textContent = `Map ${mapsDrawn} drawn.`;
  terrain.setMap(districts, !paused);
  if (paused) terrain.render(clock);
}

function updatePreview() {
  const still = reducedMotion.matches || !terrain;
  canvas.hidden = still;
  hero.classList.toggle('has-scene', !still);
  drawButton.hidden = still;
  pauseButton.hidden = still;
  instructions.hidden = still;
  count.value = still ? '1' : mapsDrawn.toString();
  if (still) {
    stopFrame();
    return;
  }
  terrain.resize();
  terrain.render(clock);
  scheduleFrame();
}

canvas.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' || paused) return;
  const cell = terrain.track(event.clientX, event.clientY);
  if (cell < 0 || cell === lastCell || event.timeStamp - lastDraw < 390) return;
  lastCell = cell;
  lastDraw = event.timeStamp;
  redrawAt(cell);
});
canvas.addEventListener('pointerleave', () => {
  lastCell = -1;
  terrain.recenter();
});
canvas.addEventListener('click', event => redrawAt(terrain.track(event.clientX, event.clientY), true));
drawButton.addEventListener('click', () => redrawAt(Math.floor(Math.random() * districts.length), true));
pauseButton.addEventListener('click', () => {
  paused = !paused;
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseButton.textContent = paused ? 'Resume motion' : 'Pause motion';
  if (paused) stopFrame();
  else scheduleFrame();
});
new IntersectionObserver(([entry]) => {
  onScreen = entry.isIntersecting;
  if (onScreen) scheduleFrame();
  else stopFrame();
}).observe(hero);
new ResizeObserver(() => {
  if (canvas.hidden) return;
  terrain.resize();
  terrain.render(clock);
}).observe(canvas);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopFrame();
  else scheduleFrame();
});
reducedMotion.addEventListener('change', updatePreview);
updatePreview();

const legacyRoutes = new Map([
  ['#resume', '#contact'],
  ['#resume/overview', '#contact'],
  ['#resume/research', '#projects'],
  ['#resume/product', '#husky-marketplace'],
  ['#resume/leadership', '#about'],
  ['#resume/education', '#about'],
  ['#resume/skills', '#about'],
  ['#calendar', '#projects'],
  ['#mail', '#contact'],
]);

const header = document.querySelector('.site-header');
const navigation = Array.from(document.querySelectorAll('.section-links a'), link => ({
  link,
  section: document.querySelector(link.hash),
}));
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--anchor-offset', `${header.offsetHeight + 16}px`);
}).observe(header);

function updateHash() {
  const hash = location.hash;
  const previousRoute = legacyRoutes.get(hash)
    ?? (hash.startsWith('#photos/') ? '#photos' : null)
    ?? (hash.startsWith('#mail/') ? '#contact' : null);
  if (previousRoute) {
    history.replaceState(null, '', previousRoute);
    document.getElementById(previousRoute.slice(1))?.scrollIntoView();
  }

}

let scrollFrame;
function updateLocation() {
  scrollFrame = undefined;
  const marker = header.offsetHeight + 34;
  const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1;
  const current = atEnd ? navigation.at(-1) : navigation.findLast(item => item.section.getBoundingClientRect().top <= marker);
  for (const item of navigation) {
    if (item === current) {
      item.link.setAttribute('aria-current', 'location');
    } else {
      item.link.removeAttribute('aria-current');
    }
  }
}

function queueLocationUpdate() {
  scrollFrame ??= requestAnimationFrame(updateLocation);
}

window.addEventListener('scroll', queueLocationUpdate, { passive: true });
window.addEventListener('resize', queueLocationUpdate);
window.addEventListener('hashchange', () => {
  updateHash();
  queueLocationUpdate();
});
updateHash();
queueLocationUpdate();

const galleryLinks = Array.from(document.querySelectorAll('.gallery-grid a'));
const galleryFocusKey = 'binabak:gallery-focus';

for (const link of galleryLinks) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try {
      sessionStorage.setItem(galleryFocusKey, link.getAttribute('href'));
    } catch {
      // The native link still opens when storage is unavailable.
    }
  });
}

window.addEventListener('pageshow', event => {
  try {
    const lastPhoto = sessionStorage.getItem(galleryFocusKey);
    sessionStorage.removeItem(galleryFocusKey);
    const restored = event.persisted || performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
    if (restored) {
      galleryLinks.find(link => link.getAttribute('href') === lastPhoto)?.focus({ preventScroll: true });
    }
  } catch {
    // Scroll restoration is still available without storage.
  }
});
