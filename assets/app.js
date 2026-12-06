import { boundaries, columns, districtColors, initialMap, recombine, rows } from './districts.js';

const canvas = document.getElementById('district-map');
const context = canvas.getContext('2d');
const drawButton = document.querySelector('.map-draw');
const instructions = document.querySelector('.map-instructions');
const count = document.getElementById('map-count');
const status = document.getElementById('map-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const cellPixels = canvas.width / columns;

let districts = initialMap();
let mapsDrawn = 1;
let lastCell = -1;
let lastDraw = -Infinity;

function paintMap() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.scale(cellPixels, cellPixels);
  districts.forEach((district, cell) => {
    context.fillStyle = districtColors[district];
    context.fillRect(cell % columns, Math.floor(cell / columns), 1, 1);
  });
  context.strokeStyle = 'rgba(37, 39, 32, .5)';
  context.lineWidth = .035;
  context.beginPath();
  for (let x = 1; x < columns; x++) {
    context.moveTo(x, 0);
    context.lineTo(x, rows);
  }
  for (let y = 1; y < rows; y++) {
    context.moveTo(0, y);
    context.lineTo(columns, y);
  }
  context.stroke();

  context.strokeStyle = '#252720';
  context.lineWidth = .11;
  context.lineCap = 'square';
  context.beginPath();
  for (const [x, y, toX, toY] of boundaries(districts)) {
    context.moveTo(x, y);
    context.lineTo(toX, toY);
  }
  context.stroke();
  context.restore();
}

function redrawAt(cell, announce = false) {
  if (canvas.hidden) return;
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
  paintMap();
}

function pointerCell(event) {
  const bounds = canvas.getBoundingClientRect();
  const column = Math.max(0, Math.min(columns - 1, Math.floor((event.clientX - bounds.left) / bounds.width * columns)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor((event.clientY - bounds.top) / bounds.height * rows)));
  return row * columns + column;
}

function updatePreview() {
  const still = reducedMotion.matches || !context;
  canvas.hidden = still;
  drawButton.hidden = still;
  instructions.hidden = still;
  if (still) {
    count.value = '1';
  } else {
    count.value = mapsDrawn.toString();
    paintMap();
  }
}

canvas.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' || event.timeStamp - lastDraw < 130) return;
  const cell = pointerCell(event);
  if (cell === lastCell) return;
  lastCell = cell;
  lastDraw = event.timeStamp;
  redrawAt(cell);
});
canvas.addEventListener('pointerleave', () => { lastCell = -1; });
canvas.addEventListener('click', event => redrawAt(pointerCell(event), true));
drawButton.addEventListener('click', () => redrawAt(Math.floor(Math.random() * districts.length), true));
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
