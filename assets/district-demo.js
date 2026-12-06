const demo = document.querySelector('.district-demo');
const toggle = demo.querySelector('.demo-toggle');
const result = demo.querySelector('.demo-result');
const score = result.querySelector('strong');
const map = demo.querySelector('#vote-map');
const vertical = map.querySelector('[data-layout="vertical"]');
const horizontal = map.querySelector('[data-layout="horizontal"]');
const voters = Array.from(map.querySelectorAll('[data-group]'));
let moved = false;

function countOrangeWins(direction) {
  const totals = [0, 0, 0];
  for (const mark of voters) {
    const district = Math.floor(Number(mark.dataset[direction]) / 2);
    if (mark.dataset.group === 'O') totals[district]++;
  }
  return totals.filter(total => total > 6).length;
}

toggle.addEventListener('click', () => {
  moved = !moved;
  vertical.toggleAttribute('hidden', moved);
  horizontal.toggleAttribute('hidden', !moved);
  const wins = countOrangeWins(moved ? 'row' : 'col');
  score.textContent = `${wins} of 3 districts`;
  map.setAttribute('aria-label', `Thirty-six voters split into three ${moved ? 'horizontal' : 'vertical'} districts. Orange wins ${wins} of three districts.`);
  toggle.textContent = moved ? 'Restore the original lines' : 'Move the lines';

  const existingNote = result.querySelector('.demo-note');
  if (moved && !existingNote) {
    const note = document.createElement('span');
    note.className = 'demo-note';
    note.textContent = ' All 36 voters stayed in the same places.';
    result.append(note);
  } else {
    existingNote?.remove();
  }
});

toggle.hidden = false;
