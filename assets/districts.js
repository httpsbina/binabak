// Each cell is a fictional precinct with a population of one.
export const columns = 18;
export const rows = 12;
export const districtSize = 36;
export const districtColors = ['#a5aa76', '#cc965b', '#80999b', '#cfac9a', '#a591a3', '#7e9c80'];
const cellCount = columns * rows;
const neighbors = Array.from({ length: cellCount }, (_, cell) => {
  const column = cell % columns;
  const row = Math.floor(cell / columns);
  return [
    column > 0 ? cell - 1 : -1,
    column < columns - 1 ? cell + 1 : -1,
    row > 0 ? cell - columns : -1,
    row < rows - 1 ? cell + columns : -1,
  ].filter(neighbor => neighbor !== -1);
});

function shuffled(items, random) {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

function balancedTreeCut(cells, random) {
  const parent = new Int16Array(cellCount).fill(-1);
  const size = new Uint8Array(cellCount);
  const root = cells[Math.floor(random() * cells.length)];
  const stack = [root];
  const order = [];
  parent[root] = root;

  // A randomized depth-first spanning tree of the joined districts.
  const included = new Set(cells);
  while (stack.length) {
    const cell = stack.pop();
    order.push(cell);
    size[cell] = 1;
    for (const next of shuffled(neighbors[cell], random)) {
      if (!included.has(next) || parent[next] !== -1) continue;
      parent[next] = cell;
      stack.push(next);
    }
  }

  let cut = -1;
  for (let index = order.length - 1; index > 0; index--) {
    const cell = order[index];
    if (size[cell] === districtSize && cut === -1) cut = cell;
    size[parent[cell]] += size[cell];
  }
  if (cut === -1) return null;

  const branch = new Set([cut]);
  for (const cell of order) {
    if (branch.has(parent[cell])) branch.add(cell);
  }
  return branch;
}

export function recombine(map, focus, random = Math.random) {
  const selected = map[focus];
  const adjacent = new Set();
  for (let cell = 0; cell < cellCount; cell++) {
    if (map[cell] !== selected) continue;
    for (const next of neighbors[cell]) {
      if (map[next] !== selected) adjacent.add(map[next]);
    }
  }

  for (const other of shuffled(adjacent, random)) {
    const joined = Array.from(map.keys()).filter(cell => map[cell] === selected || map[cell] === other);
    for (let attempt = 0; attempt < 10; attempt++) {
      const branch = balancedTreeCut(joined, random);
      if (!branch) continue;
      const branchDistrict = branch.has(focus) ? selected : other;
      const outsideDistrict = branchDistrict === selected ? other : selected;
      const nextMap = map.slice();
      for (const cell of joined) nextMap[cell] = branch.has(cell) ? branchDistrict : outsideDistrict;
      if (joined.some(cell => nextMap[cell] !== map[cell])) return nextMap;
    }
  }
  return map;
}

export function initialMap() {
  let seed = 21991;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  let map = Uint8Array.from({ length: cellCount }, (_, cell) =>
    Math.floor((cell % columns) / 6) + 3 * Math.floor(cell / (columns * 6)));
  for (const focus of [54, 82, 114, 162, 123, 147, 92]) {
    map = recombine(map, focus, random);
  }
  return map;
}

export function boundaries(map) {
  const segments = [];
  for (let cell = 0; cell < cellCount; cell++) {
    const x = cell % columns;
    const y = Math.floor(cell / columns);
    if (x < columns - 1 && map[cell] !== map[cell + 1]) {
      segments.push([x + 1, y, x + 1, y + 1]);
    }
    if (y < rows - 1 && map[cell] !== map[cell + columns]) {
      segments.push([x, y + 1, x + 1, y + 1]);
    }
  }
  return segments;
}
