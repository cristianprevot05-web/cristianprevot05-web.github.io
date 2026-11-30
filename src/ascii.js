// Hero: the portrait redrawn as glyphs, and a lens that shows the real photo wherever the pointer goes.
// Same shader as the Axle site; here the wall behind is light, so the dark parts become glyphs.
import { gsap } from 'gsap';
import { program, uniforms, texture, rgb, whenVisible } from './gl.js';

const RAMP = ' .:-=+*xX#';
const SLOTS = 16; // atlas slots, a power of two so the atlas can have mipmaps

const VS = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uView;
uniform float uCell, uDpr, uRad, uReveal, uOut, uTime;
uniform vec4 uRect, uCover;
uniform vec2 uMouse;
uniform sampler2D uAtlas, uPhoto, uMask;
uniform vec3 uA, uB, uC;
const float N = ${RAMP.length}.;
const float S = ${SLOTS}.;
float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float inRect(vec2 r) { return step(0., r.x) * step(r.x, 1.) * step(0., r.y) * step(r.y, 1.); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  float cell = uCell * (1. + uOut * 3.);
  vec2 id = floor(p / cell);
  vec2 f = fract(p / cell);
  vec2 c = (id + .5) * cell;

  // brightness of the photo under this cell, faded at the frame's edges
  vec2 r = (c - uRect.xy) / uRect.zw;
  float inside = inRect(r);
  vec2 e = min(r, 1. - r);
  float lum = dot(texture2D(uPhoto, uCover.zw + clamp(r, 0., 1.) * uCover.xy).rgb, vec3(.299, .587, .114));
  lum = pow(smoothstep(.2, .92, 1. - lum), .8) * inside * smoothstep(0., .05, min(e.x, e.y));

  // the wordmark, a sparse field, and a glow of flickering glyphs around the pointer
  float word = texture2D(uMask, c / uView).a;
  float h = hash(id);
  float fl = hash(id + floor(uTime * 9.));
  float halo = (1. - smoothstep(0., max(uRad, 1.) * 2.6, distance(c, uMouse))) * step(1., uRad);
  float field = step(.972, h) * .22 + halo * step(.5, fl) * .6;
  float v = max(lum, max(word * (.52 + halo * .45), field * (1. - inside)));

  // decode-in: each cell flickers through random glyphs before it settles
  float order = h * .45 + c.x / uView.x * .35 + c.y / uView.y * .2;
  float t = clamp((uReveal * 1.45 - order) / .25, 0., 1.);
  float scr = step(.001, t) * step(t, .999);
  float g = scr > .5 ? 1. + floor(fl * (N - 1.)) : floor(clamp(v, 0., .999) * N);
  float m = texture2D(uAtlas, vec2((g + f.x) / S, f.y)).a;

  vec3 col = mix(uA, uB, clamp(c.x / uView.x * .7 + c.y / uView.y * .5, 0., 1.));
  col = mix(col, uC, smoothstep(.55, 1., v) * .75);
  col = mix(col, uB, scr);
  float a = m * step(.001, t) * max(scr, smoothstep(0., .06, v)) * (1. - uOut);

  // the lens: inside it, the real photo, edged by a thin ring
  vec2 rp = (p - uRect.xy) / uRect.zw;
  float on = inRect(rp) * smoothstep(.9, 1., uReveal) * (1. - uOut);
  float d = distance(p, uMouse);
  float lens = (1. - smoothstep(uRad - 1.5 * uDpr, uRad, d)) * on;
  float ring = (1. - smoothstep(0., 1.5 * uDpr, abs(d - uRad))) * on * step(1., uRad);
  vec3 real = texture2D(uPhoto, uCover.zw + clamp(rp, 0., 1.) * uCover.xy).rgb;
  vec3 o = col * a;
  o = mix(o, real, lens);
  a = mix(a, 1., lens);
  o = mix(o, uB, ring);
  a = max(a, ring);
  gl_FragColor = vec4(o, a);
}`;

function atlas() {
  const s = 64;
  const cv = document.createElement('canvas');
  cv.width = s * SLOTS;
  cv.height = s;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.font = `800 ${s * 0.8}px Archivo, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...RAMP].forEach((ch, i) => g.fillText(ch, i * s + s / 2, s * 0.54));
  return cv;
}

export async function createAscii(canvas, img, { area, word, colors, fine }) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });
  if (!gl) throw new Error('webgl');
  const prog = program(gl, VS, FS);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = uniforms(gl, prog, ['uView', 'uCell', 'uDpr', 'uRad', 'uReveal', 'uOut', 'uTime', 'uRect', 'uCover', 'uMouse', 'uAtlas', 'uPhoto', 'uMask', 'uA', 'uB', 'uC']);

  gl.activeTexture(gl.TEXTURE0);
  texture(gl, atlas(), true);
  gl.activeTexture(gl.TEXTURE1);
  texture(gl, img, false);
  gl.activeTexture(gl.TEXTURE2);
  const maskCv = document.createElement('canvas');
  const mask = texture(gl, maskCv, false);
  gl.uniform1i(U.uAtlas, 0);
  gl.uniform1i(U.uPhoto, 1);
  gl.uniform1i(U.uMask, 2);
  gl.uniform3fv(U.uA, rgb(colors[0]));
  gl.uniform3fv(U.uB, rgb(colors[1]));
  gl.uniform3fv(U.uC, rgb(colors[2]));
  if (gl.getError() !== gl.NO_ERROR) throw new Error('webgl setup');

  const state = { reveal: 0, out: 0, light: 0 };
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: false, last: -1e9, snap: true };
  let W = 0;
  let H = 0;
  let dpr = 1;
  let cellCss = 8;
  const rect = { x: 0, y: 0, w: 1, h: 1 };

  function drawMask() {
    const ms = 2 / cellCss;
    maskCv.width = Math.ceil(W * ms);
    maskCv.height = Math.ceil(H * ms);
    const g = maskCv.getContext('2d');
    if (word && getComputedStyle(word).display !== 'none') {
      const r = word.getBoundingClientRect();
      const b = canvas.getBoundingClientRect();
      const text = word.textContent.trim();
      g.font = '900 100px Archivo';
      const m = g.measureText(text);
      const sx = r.width / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
      const sy = r.height / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
      g.setTransform(sx * ms, 0, 0, sy * ms, (r.left - b.left + m.actualBoundingBoxLeft * sx) * ms, (r.top - b.top + m.actualBoundingBoxAscent * sy) * ms);
      g.fillStyle = '#fff';
      g.fillText(text, 0, 0);
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, mask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskCv);
  }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cellCss = W < 760 ? 6 : 8;
    const b = canvas.getBoundingClientRect();
    const r = img.getBoundingClientRect();
    Object.assign(rect, { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height });
    // object-fit: cover; object-position: 50% 30%
    const ra = r.width / r.height;
    const ia = img.naturalWidth / img.naturalHeight;
    const sc = ra > ia ? [1, ia / ra] : [ra / ia, 1];
    gl.uniform4f(U.uCover, sc[0], sc[1], (1 - sc[0]) * 0.5, (1 - sc[1]) * 0.3);
    gl.uniform4f(U.uRect, rect.x * dpr, rect.y * dpr, rect.w * dpr, rect.h * dpr);
    gl.uniform2f(U.uView, canvas.width, canvas.height);
    gl.uniform1f(U.uCell, cellCss * dpr);
    gl.uniform1f(U.uDpr, dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    drawMask();
  }
  new ResizeObserver(resize).observe(canvas); // the canvas is hidden until WebGL is confirmed
  resize();

  area.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = canvas.getBoundingClientRect();
    mouse.tx = e.clientX - b.left;
    mouse.ty = e.clientY - b.top;
    mouse.on = true;
    mouse.last = performance.now();
  });
  area.addEventListener('pointerleave', () => { mouse.on = false; });

  let visible = false;
  whenVisible(area, (v) => { visible = v; });
  const radius = fine ? 150 : 96;

  gsap.ticker.add((time) => {
    if (!visible || !W) return;
    // With no pointer on it, the lens wanders over the photo by itself.
    if (!mouse.on && performance.now() - mouse.last > 1200) {
      mouse.tx = rect.x + rect.w * (0.5 + 0.3 * Math.sin(time * 0.45));
      mouse.ty = rect.y + rect.h * (0.4 + 0.28 * Math.sin(time * 0.33 + 1.3));
    }
    if (mouse.snap) { mouse.x = mouse.tx; mouse.y = mouse.ty; mouse.snap = false; }
    mouse.x += (mouse.tx - mouse.x) * 0.14;
    mouse.y += (mouse.ty - mouse.y) * 0.14;
    state.light += ((state.reveal >= 1 ? 1 : 0) - state.light) * 0.06;
    gl.uniform2f(U.uMouse, mouse.x * dpr, mouse.y * dpr);
    gl.uniform1f(U.uRad, radius * dpr * state.light);
    gl.uniform1f(U.uReveal, state.reveal);
    gl.uniform1f(U.uOut, state.out);
    gl.uniform1f(U.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });

  return {
    state,
    reveal: (duration) => gsap.to(state, { reveal: 1, duration, ease: 'power1.inOut' }),
  };
}
