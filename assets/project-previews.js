const comparison = document.querySelector('.district-comparison');
const scrubber = comparison.querySelector('.district-scrubber');
const rangeLabel = comparison.querySelector('.district-range');
const range = rangeLabel.querySelector('input');
const before = comparison.querySelector('#district-preview-before rect');
const after = comparison.querySelector('#district-preview-after rect');
const divider = comparison.querySelector('.district-comparison-divider');
const mapLeft = 4;
const mapWidth = 312;
let compareTouch;

function compareBoundaries() {
  const original = range.valueAsNumber;
  const split = mapWidth * original / 100;
  before.setAttribute('width', split);
  after.setAttribute('x', mapLeft + split);
  after.setAttribute('width', mapWidth - split);
  divider.setAttribute('transform', `translate(${split - mapWidth / 2} 0)`);
  range.setAttribute('aria-valuetext', `${original}% original lines, ${100 - original}% redrawn lines`);
}

function compareAtPointer(event) {
  const bounds = scrubber.getBoundingClientRect();
  range.value = Math.round(100 * (event.clientX - bounds.left) / bounds.width);
  compareBoundaries();
}

scrubber.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  scrubber.setPointerCapture(event.pointerId);
  if (event.pointerType === 'touch') {
    compareTouch = { x: event.clientX, y: event.clientY, active: false };
    return;
  }
  compareAtPointer(event);
});
scrubber.addEventListener('pointermove', event => {
  if (!scrubber.hasPointerCapture(event.pointerId)) return;
  if (compareTouch && !compareTouch.active) {
    const across = Math.abs(event.clientX - compareTouch.x);
    const down = Math.abs(event.clientY - compareTouch.y);
    if (across < 8 || across <= down) return;
    compareTouch.active = true;
  }
  compareAtPointer(event);
});
scrubber.addEventListener('lostpointercapture', () => { compareTouch = undefined; });
range.addEventListener('input', compareBoundaries);
rangeLabel.hidden = false;
scrubber.classList.add('is-scrubbable');
compareBoundaries();

const sensorViewport = document.querySelector('.sensor-viewport');
const panHint = document.querySelector('[data-pan-hint]');
let panStart;
sensorViewport.scrollLeft = (sensorViewport.scrollWidth - sensorViewport.clientWidth) / 2;
sensorViewport.classList.add('is-pannable');
panHint.hidden = false;

sensorViewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.pointerType === 'touch') return;
  panStart = { x: event.clientX, scrollLeft: sensorViewport.scrollLeft };
  sensorViewport.setPointerCapture(event.pointerId);
  sensorViewport.classList.add('is-panning');
});
sensorViewport.addEventListener('pointermove', event => {
  if (!panStart || !sensorViewport.hasPointerCapture(event.pointerId)) return;
  sensorViewport.scrollLeft = panStart.scrollLeft + panStart.x - event.clientX;
});
sensorViewport.addEventListener('lostpointercapture', () => {
  panStart = undefined;
  sensorViewport.classList.remove('is-panning');
});
