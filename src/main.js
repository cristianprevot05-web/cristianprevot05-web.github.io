// The portrait in glyphs with a lens, the typing line, the ribbons and the Central screens.
// Build: npm run build (esbuild bundles it into app.js). The page reads the same in PT and EN:
// every string the script shows comes from the HTML.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createAscii } from './ascii.js';

gsap.registerPlugin(ScrollTrigger);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const cssVar = (n) => getComputedStyle(root).getPropertyValue(n).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Central: switch between its screens.
for (const box of $$('[data-shots]')) {
  const img = $('figure img', box);
  const cap = $('figcaption', box);
  const btns = $$('[data-shot]', box);
  addEventListener('load', () => btns.forEach((b) => { new Image().src = b.dataset.src; }), { once: true });
  for (const b of btns) {
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      btns.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      Object.assign(img, { src: b.dataset.src, alt: b.dataset.alt });
      img.dataset.fit = b.dataset.fit || 'cover';
      cap.textContent = b.dataset.cap;
      if (!calm) gsap.fromTo(img, { autoAlpha: 0, scale: 1.015 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: 'power3.out' });
    });
  }
}

if (calm) root.classList.add('ready');
else start();

async function start() {
  const photo = $('.hero__photo');
  await Promise.all([document.fonts.load('800 50px Archivo'), photo.decode().catch(() => {})]);
  let ascii = null;
  try {
    ascii = await createAscii($('.hero__gl'), photo, { area: $('.hero'), colors: [cssVar('--violet'), cssVar('--accent'), cssVar('--paper')], fine });
    root.classList.add('gl');
  } catch { ascii = null; }
  heroIn(ascii);
  root.classList.add('ready');
  typing();
  scenes(ascii);
}

function heroIn(ascii) {
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.fromTo('.hero__h .ln > span', { yPercent: 105 }, { yPercent: 0, autoAlpha: 1, duration: 1.2, stagger: 0.1 }, 0.1)
    .fromTo('.u__line mask path', { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.9, ease: 'power2.inOut' }, 0.9)
    .fromTo('.hero [data-in]', { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.08, ease: 'power3.out' }, 0.7)
    .fromTo('.note--me', { autoAlpha: 0, y: -10 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'back.out(2)' }, 1.6)
    .fromTo('.note--me path', { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, ease: 'power2.out' }, 1.8);
  if (ascii) ascii.reveal(2.2);
}

// The line under the name types one skill, holds it, erases it and types the next.
async function typing() {
  const box = $('.type');
  if (!box) return;
  const t = $('.type__t', box);
  const list = JSON.parse(box.dataset.phrases);
  for (let i = 0; ; i = (i + 1) % list.length) {
    await wait(2600);
    for (let n = t.textContent.length; n >= 0; n--) { t.textContent = t.textContent.slice(0, n); await wait(18); }
    await wait(380);
    const next = list[(i + 1) % list.length];
    for (let n = 1; n <= next.length; n++) { t.textContent = next.slice(0, n); await wait(42); }
  }
}

function scenes(ascii) {
  // Leaving the hero, the glyphs grow and thin out.
  if (ascii) gsap.to(ascii.state, { out: 1, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

  // Section heads: a violet and a magenta copy slide out of them.
  for (const h of $$('.echo')) ScrollTrigger.create({ trigger: h, start: 'top 82%', once: true, onEnter: () => h.classList.add('is-on') });
  for (const el of $$('[data-reveal]')) gsap.from(el, { y: 48, autoAlpha: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  for (const n of $$('.work .note, .foot .note')) {
    gsap.fromTo(n, { autoAlpha: 0, y: -10 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'back.out(2)', scrollTrigger: { trigger: n, start: 'top 85%', once: true } });
    gsap.fromTo($('path', n), { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, delay: 0.25, ease: 'power2.out', scrollTrigger: { trigger: n, start: 'top 85%', once: true } });
  }
  gsap.from('.sticker', { autoAlpha: 0, y: -40, scale: 1.4, duration: 0.55, stagger: 0.12, ease: 'back.out(2.4)', scrollTrigger: { trigger: '.stickers', start: 'top 90%', once: true } });

  // Ribbons: the words run along the bands, faster while the page moves.
  const tps = $$('.ribbons textPath');
  if (!tps.length) return;
  const loops = tps.map((tp) => tp.parentNode.getComputedTextLength() / 2);
  const off = [0, -loops[1]];
  let vel = 0;
  let on = false;
  ScrollTrigger.create({
    trigger: '.ribbons', start: 'top bottom', end: 'bottom top',
    onToggle: (s) => { on = s.isActive; },
    onUpdate: (s) => { vel = s.getVelocity() / 60; },
  });
  gsap.ticker.add((t, dt) => {
    if (!on || !loops[0]) return;
    const v = (0.05 + Math.min(Math.abs(vel), 60) * 0.02) * dt;
    off[0] -= v;
    if (off[0] < -loops[0]) off[0] += loops[0];
    off[1] += v;
    if (off[1] > 0) off[1] -= loops[1];
    tps[0].setAttribute('startOffset', off[0]);
    tps[1].setAttribute('startOffset', off[1]);
    vel *= 0.92;
  });
}
