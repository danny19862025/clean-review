import { clamp01, ramp, reducedMotion, smooth } from './dom.js';

/* ---------- Colour helpers for the day-to-night scene ---------- */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/* ---------- Hero scene: code minimap horizon, loupe setting behind it ---------- */

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

// Each bar is one source line turned upright: blocks of lines, blank-line gaps, indentation steps.
function buildLayer(group, { seed, step, width, min, max, base, caps = 0 }) {
  const rand = seeded(seed);
  const flagged = [];
  let indent = 0;
  if (base > 0) {
    // Solid ground under the bars so the layer reads as terrain as it rises.
    group.appendChild(svgEl('rect', { x: 0, y: 900 - min * 0.45, width: 1440, height: base + min }));
  }
  for (let x = -step; x < 1440 + step; x += step) {
    if (rand() < 0.12) {
      indent = 0;
      continue;
    }
    if (rand() < 0.3) indent = Math.max(0, Math.min(3, indent + (rand() < 0.5 ? -1 : 1)));
    const h = min + (max - min) * (0.25 + 0.55 * rand()) - indent * (max - min) * 0.08;
    const y = 900 - h;
    group.appendChild(svgEl('rect', { x, y, width, height: h + base, rx: 3 }));
    if (caps && rand() < caps) {
      const cap = svgEl('rect', { x, y, width, height: 7, rx: 2, class: 'cap' });
      flagged.push(cap);
    }
  }
  for (const cap of flagged) group.appendChild(cap);
  return flagged;
}

export function initScene() {
  const scene = document.getElementById('scene');
  const svg = document.getElementById('scene-art');
  const header = document.getElementById('site-header');
  const copy = document.getElementById('hero-copy');
  const caption = document.getElementById('scene-caption');
  const lens = document.getElementById('lens');
  const ticks = document.getElementById('lens-ticks');
  const stops = ['sky-a', 'sky-b', 'sky-c'].map((id) => document.getElementById(id));

  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 100 : 104;
    ticks.appendChild(svgEl('line', {
      x1: Math.cos(a) * r1, y1: Math.sin(a) * r1,
      x2: Math.cos(a) * 109, y2: Math.sin(a) * 109,
    }));
  }

  const layers = [
    { g: document.getElementById('layer-back'), day: '#a3b1bd', night: '#1a202a', rise: 60, opts: { seed: 7, step: 15, width: 10, min: 80, max: 330, base: 0 } },
    { g: document.getElementById('layer-mid'), day: '#5f6d7b', night: '#131820', rise: 150, opts: { seed: 19, step: 21, width: 14, min: 60, max: 230, base: 400 } },
    { g: document.getElementById('layer-front'), day: '#10151c', night: '#141a23', rise: 280, opts: { seed: 42, step: 29, width: 21, min: 34, max: 160, base: 900, caps: 0.16 } },
  ];
  let caps = [];
  for (const layer of layers) {
    const flagged = buildLayer(layer.g, layer.opts);
    if (flagged.length) caps = flagged;
  }

  const skyDay = ['#b9c6d0', '#d9e0e5', '#eef1f2'];
  const skyDusk = ['#3a4552', '#6b6f78', '#c98a52'];
  const skyNight = ['#07090d', '#0b0e13', '#151a22'];
  const skyAt = (i, t) => (t < 0.5
    ? mix(skyDay[i], skyDusk[i], t * 2)
    : mix(skyDusk[i], skyNight[i], (t - 0.5) * 2));
  let lastFixed = null;

  const update = () => {
    const vh = window.innerHeight;
    const rect = scene.getBoundingClientRect();
    const p = reducedMotion ? 0 : clamp01(-rect.top / Math.max(1, rect.height - vh));
    const night = smooth(ramp(p, 0.12, 0.62));

    // Lens position follows the visible part of the sliced viewBox.
    const box = svg.getBoundingClientRect();
    const aspect = box.width / Math.max(1, box.height);
    const visW = Math.min(1440, 900 * aspect);
    const visH = Math.min(900, 1440 / aspect);
    const top = 900 - visH;
    const narrow = visW < 900;
    const lx = 720 + visW * (narrow ? 0.24 : 0.355);
    const ly = top + visH * (narrow ? 0.84 : 0.5) + p * visH * (narrow ? 0.3 : 0.5);
    lens.setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) scale(${narrow ? 0.45 : 0.86})`);

    stops.forEach((stop, i) => stop.setAttribute('stop-color', skyAt(i, night)));
    for (const layer of layers) {
      layer.g.style.transform = `translate3d(0, ${(-p * layer.rise).toFixed(1)}px, 0)`;
      layer.g.setAttribute('fill', mix(layer.day, layer.night, night));
    }

    scene.style.setProperty('--ground', night.toFixed(3));

    const fixed = p > 0.5;
    if (fixed !== lastFixed) {
      lastFixed = fixed;
      for (const cap of caps) cap.setAttribute('fill', fixed ? '#4cc38a' : '#f0646a');
    }

    const out = ramp(p, 0.02, 0.3);
    copy.style.opacity = String(1 - out);
    copy.style.transform = `translate3d(0, ${(-out * 70).toFixed(1)}px, 0)`;
    copy.style.visibility = out >= 1 ? 'hidden' : 'visible';

    const capIn = ramp(p, 0.4, 0.55);
    const capOut = ramp(p, 0.82, 0.97);
    caption.style.opacity = String(capIn * (1 - capOut));
    caption.style.transform = `translate(-50%, ${((1 - capIn) * 24 - capOut * 24).toFixed(1)}px)`;

    header.classList.toggle('is-night', night > 0.35 || rect.bottom < vh * 0.5);
    header.classList.toggle('is-glass', window.scrollY > 140);
  };

  return update;
}
