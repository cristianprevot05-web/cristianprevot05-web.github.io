// Globo de pontos (Three.js) que dá para arrastar, e as entradas com GSAP.
// Build: npm run build (o esbuild junta tudo em app.js, só com o que é usado).
import { WebGLRenderer, Scene, PerspectiveCamera, Group, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial } from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function globe(stage) {
  const canvas = stage?.querySelector('canvas');
  if (!canvas) return null;
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    canvas.remove(); // sem WebGL fica só o círculo amarelo
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  // Mesma câmera e inclinação do topo do perfil, que foi calculado no Node.
  const scene = new Scene();
  const cam = new PerspectiveCamera(22, 1, 0.1, 100);
  cam.position.z = 6;
  const grab = new Group(), tilt = new Group(), spin = new Group();
  tilt.rotation.set(0.38, 0, -0.16);
  scene.add(grab); grab.add(tilt); tilt.add(spin);

  // Anéis de latitude em meio-tom: menos pontos perto dos polos.
  const pos = [];
  for (let lat = -84; lat <= 84; lat += 6) {
    const a = (lat * Math.PI) / 180, n = Math.max(6, Math.round(64 * Math.cos(a)));
    for (let k = 0; k < n; k++) {
      const b = (k / n) * Math.PI * 2 + lat * 0.05;
      pos.push(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b));
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uSize: { value: 4 } },
    // vF > 0 é a face virada para a câmera: ponto maior e opaco; atrás, menor e apagado.
    vertexShader: `uniform float uSize; varying float vF;
      void main() {
        vF = normalize(normalMatrix * position).z;
        gl_PointSize = uSize * (0.55 + 0.45 * (vF * 0.5 + 0.5));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying float vF;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float o = mix(0.1, 1.0, smoothstep(-0.15, 0.4, vF));
        gl_FragColor = vec4(0.082, 0.078, 0.071, smoothstep(0.5, 0.4, d) * o);
      }`,
  });
  spin.add(new Points(geo, mat));

  // Gira sozinho uma volta a cada 48 s, como no perfil. Arrastar dá impulso, que volta ao ritmo.
  const auto = calm ? 0 : (Math.PI * 2) / 48;
  let vel = auto, rx = 0, drag = null, last = performance.now(), raf = 0;
  const touched = () => stage.classList.add('is-touched');

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    canvas.setPointerCapture(e.pointerId);
    stage.classList.add('is-dragging');
    touched();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = 3 / canvas.clientWidth, dx = (e.clientX - drag.x) * k, dt = Math.max(16, e.timeStamp - drag.t) / 1000;
    spin.rotation.y += dx;
    rx = clamp(rx + (e.clientY - drag.y) * k, -0.6, 0.6);
    vel = clamp(dx / dt, -8, 8);
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  const end = () => { drag = null; stage.classList.remove('is-dragging'); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key], up = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (side) vel = side * 3;
    else if (up) rx = clamp(rx + up * 0.2, -0.6, 0.6);
    else return;
    e.preventDefault();
    touched();
  });

  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!drag) {
      vel += (auto - vel) * (1 - Math.exp(-dt * 1.6));
      spin.rotation.y += vel * dt;
      rx *= Math.exp(-dt * 1.5);
    }
    grab.rotation.x = rx;
    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  };
  // Só desenha enquanto o globo está na tela.
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf);
    if (e.isIntersecting) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }).observe(stage);
  new ResizeObserver(() => {
    const s = canvas.clientWidth;
    renderer.setSize(s, s, false);
    mat.uniforms.uSize.value = s * 0.0095 * renderer.getPixelRatio();
    renderer.render(scene, cam);
  }).observe(canvas);

  return { nudge: (v) => { if (!drag) vel = auto + v; } };
}

const g = globe(document.querySelector('.stage'));

// Troca das telas da Central.
for (const box of document.querySelectorAll('[data-shots]')) {
  const img = box.querySelector('figure img'), cap = box.querySelector('figcaption');
  const btns = [...box.querySelectorAll('[data-shot]')];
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

// Entradas: o conteúdo já aparece sem JS; aqui só ganha movimento.
gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
  // fromTo com o fim explícito: o CSS esconde tudo até o .ready, então o "fim" lido seria 0.
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .fromTo('.disc', { scale: 0.55, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 1.3 })
    .fromTo('.stage canvas', { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.4, ease: 'power1.out' }, 0.4)
    .fromTo('.hero h1 .ln', { yPercent: 35, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1.1, stagger: 0.12 }, 0.3)
    .fromTo('.hero [data-in]', { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.08, ease: 'power3.out' }, 0.8);
  for (const el of gsap.utils.toArray('[data-reveal]')) {
    gsap.from(el, { y: 48, autoAlpha: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  }
  // Rolar a página também empurra o globo.
  if (g) ScrollTrigger.create({ trigger: '.hero', start: 'top top', end: 'bottom top', onUpdate: (s) => g.nudge(s.getVelocity() / 1500) });
});
document.documentElement.classList.add('ready');
