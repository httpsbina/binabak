import { columns, rows } from './districts.js';

const materials = [
  [175, 154, 105], [186, 107, 66], [108, 149, 140],
  [166, 122, 104], [139, 122, 152], [117, 141, 91],
];
const heights = [.76, 1.1, .62, .94, .72, 1.24];
const length = columns * rows;
const cells = Array.from({ length }, (_, index) => [index % columns - columns / 2, Math.floor(index / columns) - rows / 2]);
const mix = (a, b, fraction) => a + (b - a) * fraction;
const color = (channels, intensity) => `rgb(${channels.map(channel => Math.round(channel * intensity)).join(' ')})`;

export function createTerrain(canvas, original) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let width = 0;
  let height = 0;
  let ratio = 1;
  let time = 0;
  let changeAt = -Infinity;
  let current = original;
  let previous = original;
  let pointer = [0, 0];
  let camera = [0, 0];
  const projected = new Array(length);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    ratio = Math.min(window.devicePixelRatio || 1, 1.6);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
  }

  function setMap(map, animate) {
    previous = current;
    current = map;
    changeAt = animate ? time : -Infinity;
  }

  function polygon(vertices, fill, stroke, weight = 1) {
    ctx.beginPath();
    ctx.moveTo(vertices[0][0], vertices[0][1]);
    for (let index = 1; index < vertices.length; index++) ctx.lineTo(vertices[index][0], vertices[index][1]);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  function render(clock) {
    if (!width || !height) return;
    time = clock;
    camera = camera.map((value, axis) => mix(value, pointer[axis], .065));
    const compact = width < 790;
    const yaw = -.52 + Math.sin(clock * .00032) * .14 + camera[0] * .21;
    const pitch = .75 + Math.cos(clock * .00028) * .075 + camera[1] * .11;
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const scale = compact ? Math.min(width * .042, height * .095) : Math.min(width * .024, height * .066);
    const originX = width * (compact ? .50 : .71);
    const originY = height * (compact ? .50 : .435);
    const float = Math.sin(clock * .0011) * .35;
    const ease = 1 - (1 - Math.min(1, Math.max(0, (clock - changeAt) / 410))) ** 3;
    function project(x, y, z) {
      const horizontal = x * cosYaw - y * sinYaw;
      const forward = x * sinYaw + y * cosYaw;
      const depth = forward * sinPitch + z * cosPitch;
      const distance = 34 / (34 - depth);
      return [originX + horizontal * scale * distance, originY + (forward * cosPitch - z * sinPitch) * scale * distance, depth];
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(originX, originY, 0, originX, originY, width * .48);
    glow.addColorStop(0, 'rgba(93,118,86,.23)');
    glow.addColorStop(1, 'rgba(93,118,86,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const drift = clock * .00009;
    for (let ring = 0; ring < 17; ring++) {
      const radius = 7 + ring * 1.4;
      ctx.beginPath();
      for (let segment = 0; segment <= 76; segment++) {
        const angle = segment / 76 * Math.PI * 2;
        const wave = Math.sin(angle * 2 + ring * .23 + drift) * 1.45 + Math.cos(angle * 5 - drift) * .6;
        const [x, y] = project(Math.cos(angle) * (radius + wave) - 1.4, Math.sin(angle) * (radius + wave), -2.5 - ring * .17);
        if (segment === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ring % 4 === 0 ? 'rgba(149,179,137,.34)' : 'rgba(116,149,118,.21)';
      ctx.lineWidth = ring % 4 === 0 ? 1.05 : .67;
      ctx.stroke();
    }

    // The plinth stays below the six independently raised districts.
    const corners = [[-9.25,-6.25], [9.25,-6.25], [9.25,6.25], [-9.25,6.25]];
    const top = corners.map(([x, y]) => project(x, y, float - .32));
    const bottom = corners.map(([x, y]) => project(x, y, float - 1.32));
    polygon(bottom, '#202a23', 'rgba(188,173,121,.46)');
    for (let index = 0; index < corners.length; index++) {
      const next = (index + 1) % corners.length;
      polygon([top[index], top[next], bottom[next], bottom[index]], index % 2 ? '#344235' : '#26342c', 'rgba(150,171,130,.47)');
    }
    polygon(top, '#283329', 'rgba(206,187,133,.55)');

    const surfaces = cells.map(([x, y], index) => {
      const from = previous[index];
      const to = current[index];
      const lift = mix(heights[from], heights[to], ease) + float;
      const channels = materials[to].map((value, axis) => mix(materials[from][axis], value, ease));
      projected[index] = project(x + .5, y + .5, lift);
      return { x, y, lift, channels, depth: projected[index][2], index };
    });
    const ordered = [...surfaces].sort((a, b) => a.depth - b.depth);
    for (const { x, y, lift, channels, index } of ordered) {
      const district = current[index];
      const col = index % columns;
      const row = Math.floor(index / columns);
      const boundary = [
        row === 0 || current[index - columns] !== district,
        col === columns - 1 || current[index + 1] !== district,
        row === rows - 1 || current[index + columns] !== district,
        col === 0 || current[index - 1] !== district,
      ];
      const inset = .024;
      const vertices = [[x+inset,y+inset], [x+1-inset,y+inset], [x+1-inset,y+1-inset], [x+inset,y+1-inset]];
      const face = vertices.map(([px, py]) => project(px, py, lift));
      // Front-facing exposed faces make the elevation legible at every angle.
      for (const side of [2, sinYaw < 0 ? 3 : 1]) {
        if (!boundary[side]) continue;
        const end = (side + 1) % 4;
        const low = float - .25;
        polygon([face[side], face[end], project(...vertices[end], low), project(...vertices[side], low)], color(channels, side === 2 ? .56 : .42));
      }
      const tint = .95 + Math.sin(index * 1.82) * .041;
      polygon(face, color(channels, tint), 'rgba(18,26,20,.55)', .53);
      for (let side = 0; side < 4; side++) {
        if (!boundary[side]) continue;
        const next = (side + 1) % 4;
        ctx.beginPath();
        ctx.moveTo(...face[side].slice(0, 2));
        ctx.lineTo(...face[next].slice(0, 2));
        ctx.lineWidth = 1.04;
        ctx.strokeStyle = 'rgba(244,218,159,.68)';
        ctx.stroke();
      }
    }

    for (let index = 0; index < 11; index++) {
      const angle = index * .88 + drift * (index % 2 ? 1.3 : -1);
      const radius = 10.5 + (index % 6) * 2.05;
      const [x, y] = project(Math.cos(angle) * radius, Math.sin(angle) * radius, -2.8);
      ctx.fillStyle = index % 3 === 0 ? 'rgba(240,174,109,.78)' : 'rgba(153,181,143,.68)';
      ctx.beginPath();
      ctx.arc(x, y, index % 3 === 0 ? 2 : 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function track(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    pointer = [(x / rect.width - .5) * 2, (y / rect.height - .5) * 2];
    let nearest = -1;
    let distance = Math.max(14, rect.width * .028) ** 2;
    projected.forEach(([px, py], index) => {
      const difference = (px - x) ** 2 + (py - y) ** 2;
      if (difference >= distance) return;
      distance = difference;
      nearest = index;
    });
    return nearest;
  }

  return { render, resize, setMap, track, recenter: () => { pointer = [0, 0]; } };
}
