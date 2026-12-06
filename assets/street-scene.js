const hero = document.querySelector('.hero');
const canvas = hero.querySelector('.street-canvas');
const photo = hero.querySelector('.street-source');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(any-pointer: fine)');

// Reproject the photograph through its street-level vanishing point. Each
// camera ray meets the road, one of the façades, or the distant backdrop.
const vertexSource = `
attribute vec2 aImage;
uniform vec2 uFit;
uniform vec3 uCamera;
varying vec2 vImage;

float roundedJoin(float a, float b, float width) {
  float blend = max(width - abs(a - b), 0.) / width;
  return max(a, b) + width * blend * blend * .25;
}

void main() {
  vec2 vanishingPoint = vec2(.61, .66);
  vec2 ray = aImage - vanishingPoint;
  float walls = max(-ray.x / 1.50, ray.x / .54);
  float street = ray.y / .42;
  float distance = 1.0 / roundedJoin(.18, roundedJoin(walls, street, .14), .10);
  vec2 position = ray * distance - uCamera.xy;
  float cameraDepth = distance - uCamera.z;
  vec2 lookAt = vanishingPoint + uCamera.xy * .59;
  vec2 projected = lookAt + position / cameraDepth;
  vec2 clip = (projected - vec2(.5, .68)) * uFit + vec2(0., .36);
  gl_Position = vec4(clip.x * cameraDepth, -clip.y * cameraDepth, 1.05 * cameraDepth - .41, cameraDepth);
  vImage = aImage;
}`;

const fragmentSource = `
precision mediump float;
uniform sampler2D uPhoto;
varying vec2 vImage;

void main() {
  gl_FragColor = texture2D(uPhoto, vImage);
}`;

function createRenderer(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);

  // The small overscan keeps the image filled at its edges during the move.
  const rows = 56;
  const columns = 48;
  const vertices = [];
  const indices = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      vertices.push(x / columns * 1.16 - .08, y / rows * 1.16 - .08);
      if (x === columns || y === rows) continue;
      const corner = y * (columns + 1) + x;
      const nextRow = corner + columns + 1;
      indices.push(corner, nextRow, corner + 1, corner + 1, nextRow, nextRow + 1);
    }
  }
  const points = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  const image = gl.getAttribLocation(program, 'aImage');
  gl.enableVertexAttribArray(image);
  gl.vertexAttribPointer(image, 2, gl.FLOAT, false, 0, 0);
  const faces = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  const fit = gl.getUniformLocation(program, 'uFit');
  const camera = gl.getUniformLocation(program, 'uCamera');

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  return {
    upload() {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
    },
    draw([x, y, z]) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio || 1, 1.65);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        gl.viewport(0, 0, pixelWidth, pixelHeight);
      }
      const cover = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
      gl.uniform2f(fit, 2 * cover * photo.naturalWidth / width, 2 * cover * photo.naturalHeight / height);
      gl.uniform3f(camera, x, y, z);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
  };
}

let renderer;
let inView = true;
let frame = 0;
let previousTime;
let camera = [-.075, .02, -.075];
const viewpoint = [0, 0, .055];
const sideTravel = .145;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function requestDraw() {
  if (!frame && renderer && inView && !canvas.hidden && !document.hidden) frame = requestAnimationFrame(draw);
}

function draw(time) {
  frame = 0;
  const elapsed = previousTime === undefined ? 16 : clamp(time - previousTime, 1, 48);
  previousTime = time;
  const ease = 1 - Math.exp(-elapsed / 115);
  let settling = false;
  camera = camera.map((value, axis) => {
    const delta = viewpoint[axis] - value;
    if (Math.abs(delta) < .001) return viewpoint[axis];
    settling = true;
    return value + delta * ease;
  });
  renderer.draw(camera);
  if (settling) requestDraw();
  else previousTime = undefined;
}

function showStreet() {
  if (reducedMotion.matches || !photo.complete || !photo.naturalWidth) return;
  if (!renderer) {
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl || gl.isContextLost()) return;
    renderer = createRenderer(gl);
    if (!renderer) return;
  }
  renderer.upload();
  hero.dataset.street = finePointer.matches ? 'pointer' : 'touch';
  canvas.hidden = false;
  updateScroll();
}

function showStill() {
  cancelAnimationFrame(frame);
  frame = 0;
  previousTime = undefined;
  delete hero.dataset.street;
  canvas.hidden = true;
}

function updateScroll() {
  if (canvas.hidden || !inView) return;
  const bounds = hero.getBoundingClientRect();
  const progress = clamp((hero.offsetTop - bounds.top) / bounds.height, 0, 1);
  viewpoint[2] = .055 + progress * .31;
  requestDraw();
}

let drag;
hero.addEventListener('pointerdown', event => {
  if (canvas.hidden || event.pointerType === 'mouse' || event.target.closest('a')) return;
  drag = { id: event.pointerId, x: event.clientX, start: viewpoint[0] };
});
hero.addEventListener('pointermove', event => {
  if (canvas.hidden) return;
  const bounds = hero.getBoundingClientRect();
  if (event.pointerType === 'mouse') {
    viewpoint[0] = clamp(((event.clientX - bounds.left) / bounds.width - .5) * .33, -sideTravel, sideTravel);
    viewpoint[1] = clamp(((event.clientY - bounds.top) / bounds.height - .5) * .15, -.068, .068);
  } else if (drag?.id === event.pointerId) {
    viewpoint[0] = clamp(drag.start - (event.clientX - drag.x) / bounds.width * .5, -sideTravel, sideTravel);
  } else {
    return;
  }
  requestDraw();
});
for (const type of ['pointerup', 'pointercancel']) {
  hero.addEventListener(type, event => {
    if (drag?.id === event.pointerId) drag = undefined;
  });
}
hero.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse') return;
  viewpoint[0] = 0;
  viewpoint[1] = 0;
  requestDraw();
});

window.addEventListener('scroll', updateScroll, { passive: true });
document.addEventListener('visibilitychange', requestDraw);
new ResizeObserver(updateScroll).observe(hero);
new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting;
  updateScroll();
}).observe(hero);
photo.addEventListener('load', showStreet);
reducedMotion.addEventListener('change', () => reducedMotion.matches ? showStill() : showStreet());
finePointer.addEventListener('change', () => {
  if (!canvas.hidden) hero.dataset.street = finePointer.matches ? 'pointer' : 'touch';
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  renderer = undefined;
  showStill();
});
canvas.addEventListener('webglcontextrestored', showStreet);
showStreet();
