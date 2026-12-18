import { PLATFORMS_DATA, REVEAL_PASSES, RULES_DATA, WORKFLOW_PHASES } from './data.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ramp = (v, a, b) => clamp01((v - a) / (b - a));
const smooth = (v) => v * v * (3 - 2 * v);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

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

/* ---------- Reveal workbench ---------- */

function renderPass(passIndex) {
  const pass = REVEAL_PASSES[passIndex];
  const linesEl = document.getElementById('code-lines');
  const verifyEl = document.getElementById('verify-list');
  const findingEl = document.getElementById('finding-list');
  const fillEl = document.getElementById('score-fill');
  const gateEl = document.getElementById('gate-state');

  document.getElementById('diff-status').textContent = pass.status;
  document.getElementById('score-value').textContent = String(pass.score);
  fillEl.style.transform = `scaleX(${pass.score / 100})`;
  fillEl.style.backgroundColor = pass.passed ? '#4cc38a' : pass.score >= 80 ? '#e8913f' : '#f0646a';

  gateEl.textContent = pass.passed ? 'Pass' : 'Fail';
  gateEl.className = `gate-state ${pass.passed ? 'is-pass' : 'is-fail'}`;

  for (const key of ['critical', 'high', 'medium', 'low']) {
    document.getElementById(`count-${key}`).textContent = String(pass.counts[key]);
  }

  clearNode(linesEl);
  for (const line of pass.lines) {
    const stateClass = line.state === 'flagged' ? ' is-flagged' : line.state === 'fixed' ? ' is-fixed' : '';
    const row = el('div', `code-row${stateClass}`);
    row.appendChild(el('span', 'line-num', String(line.n)));
    const code = el('span', `line-code${line.muted ? ' is-muted' : ''}`, line.text || ' ');
    code.title = line.text || '';
    row.appendChild(code);
    if (line.tag) {
      row.appendChild(el('span', `line-tag ${line.state === 'flagged' ? 'is-fail' : 'is-ok'}`, line.tag));
    }
    linesEl.appendChild(row);
  }

  clearNode(verifyEl);
  for (const item of pass.verify) {
    const li = el('li', 'verify-item');
    li.appendChild(el('span', '', item.name));
    li.appendChild(el('span', item.ok ? 'status-pass' : 'status-fail', `${item.ok ? 'PASS' : 'FAIL'} (${item.detail})`));
    verifyEl.appendChild(li);
  }

  clearNode(findingEl);
  if (pass.findings.length === 0) {
    const empty = el('li', 'finding-item');
    empty.appendChild(el('span', '', 'No static issues detected'));
    empty.appendChild(el('span', 'status-pass', 'CLEAN'));
    findingEl.appendChild(empty);
  } else {
    for (const f of pass.findings) {
      const li = el('li', 'finding-item');
      li.appendChild(el('span', '', `${f.rule} :${f.line}`));
      li.appendChild(el('span', f.sev === 'HIGH' ? 'status-fail' : 'status-warn', f.sev));
      findingEl.appendChild(li);
    }
  }

  for (const btn of document.querySelectorAll('.reveal-controls .seg-btn')) {
    btn.classList.toggle('is-active', Number(btn.dataset.pass) === passIndex);
  }
  for (const step of document.querySelectorAll('.loop-step')) {
    step.classList.toggle('is-active', Number(step.dataset.step) === passIndex);
  }
}

function initRevealWorkbench() {
  const section = document.getElementById('reveal');
  const railFill = document.getElementById('loop-rail-fill');
  const pinQuery = window.matchMedia('(min-width: 900px) and (min-height: 820px)');
  let timerIds = [];
  let scrollPass = 0;
  let pinned = false;

  const stopReplay = () => {
    for (const id of timerIds) clearTimeout(id);
    timerIds = [];
  };

  const replay = () => {
    stopReplay();
    renderPass(0);
    railFill.style.transform = 'scaleX(0)';
    timerIds.push(setTimeout(() => {
      renderPass(1);
      railFill.style.transform = 'scaleX(0.5)';
    }, 950));
    timerIds.push(setTimeout(() => {
      renderPass(2);
      railFill.style.transform = 'scaleX(1)';
    }, 1950));
  };

  for (const btn of document.querySelectorAll('.reveal-controls .seg-btn')) {
    btn.addEventListener('click', () => {
      stopReplay();
      const pass = Number(btn.dataset.pass);
      renderPass(pass);
      railFill.style.transform = `scaleX(${pass / 2})`;
    });
  }
  document.getElementById('replay-reveal').addEventListener('click', replay);

  const applyMode = () => {
    pinned = pinQuery.matches && !reducedMotion;
    section.classList.toggle('is-static', !pinned);
  };
  applyMode();
  pinQuery.addEventListener('change', applyMode);

  // Unpinned layouts play the loop once when the workbench comes into view.
  let autoplayed = false;
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && !pinned && !autoplayed && !reducedMotion) {
        autoplayed = true;
        replay();
      }
    }
  }, { threshold: 0.35 });
  io.observe(section.querySelector('.workbench'));

  renderPass(0);

  // Scroll-driven: the reader's scroll steps through Before, Pass 1, After.
  return () => {
    if (!pinned) return;
    const rect = section.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    const q = clamp01(-rect.top / span);
    railFill.style.transform = `scaleX(${q})`;
    const pass = q < 0.34 ? 0 : q < 0.67 ? 1 : 2;
    if (pass !== scrollPass) {
      scrollPass = pass;
      stopReplay();
      renderPass(pass);
    }
  };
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

function initScene() {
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

/* ---------- Typed headline (kept from the original, reflow-free) ---------- */

function initHeadlineTyping() {
  const headline = document.getElementById('hero-headline');
  const holder = document.getElementById('headline-chars');
  if (!headline || !holder) return;

  const fullText = holder.textContent;
  clearNode(holder);
  const chars = [];
  for (const [w, word] of fullText.split(' ').entries()) {
    if (w > 0) {
      const space = el('span', 'ch', ' ');
      holder.appendChild(space);
      chars.push(space);
    }
    const wordEl = el('span', 'word');
    wordEl.style.whiteSpace = 'nowrap';
    for (const c of word) {
      const ch = el('span', 'ch', c);
      wordEl.appendChild(ch);
      chars.push(ch);
    }
    holder.appendChild(wordEl);
  }

  if (reducedMotion) {
    for (const ch of chars) ch.classList.add('is-on');
    return;
  }

  let timerId = null;

  const play = () => {
    if (timerId !== null) clearTimeout(timerId);
    holder.classList.remove('is-settling');
    for (const ch of chars) ch.classList.remove('is-on', 'is-caret');

    let index = 0;
    const step = () => {
      if (index > 0) chars[index - 1].classList.remove('is-caret');
      chars[index].classList.add('is-on', 'is-caret');
      index += 1;
      if (index < chars.length) {
        const delay = index === 11 ? 220 : fullText[index - 1] === ' ' ? 75 : 46;
        timerId = setTimeout(step, delay);
      } else {
        timerId = null;
        // Restart the blink animation from its first frame.
        void holder.offsetWidth;
        holder.classList.add('is-settling');
      }
    };

    timerId = setTimeout(step, 380);
  };

  headline.addEventListener('click', play);
  play();
}

/* ---------- Platforms ---------- */

function copyText(button, text) {
  if (!navigator.clipboard) return;
  const prev = button.textContent;
  navigator.clipboard.writeText(text).then(
    () => {
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = prev; }, 1400);
    },
    () => {
      button.textContent = 'Select manually';
      setTimeout(() => { button.textContent = prev; }, 1600);
    }
  );
}

function initPlatforms() {
  const rail = document.getElementById('platform-rail');
  let activeId = PLATFORMS_DATA[0].id;
  let scope = 'global';

  const renderDetail = () => {
    const platform = PLATFORMS_DATA.find((p) => p.id === activeId);
    const cmd = scope === 'project'
      ? `node bin/clean-review.mjs install ${platform.flag} --project /path/to/repo`
      : `node bin/clean-review.mjs install ${platform.flag}`;

    document.getElementById('platform-title').textContent = platform.label;
    document.getElementById('platform-summary').textContent = platform.summary;
    document.getElementById('platform-flag').textContent = platform.flag;
    document.getElementById('platform-cmd').textContent = cmd;
    document.getElementById('platform-invoke').textContent = platform.invoke;

    const list = document.getElementById('platform-files');
    clearNode(list);
    const files = scope === 'project' ? platform.projectFiles : platform.globalFiles;
    for (const file of files) {
      const li = el('li');
      li.appendChild(el('span', '', file.path));
      li.appendChild(el('span', 'file-note', file.note));
      list.appendChild(li);
    }

    for (const tab of rail.querySelectorAll('.platform-tab')) {
      const isSelected = tab.dataset.id === activeId;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    }
  };

  for (const platform of PLATFORMS_DATA) {
    const tab = el('button', 'platform-tab');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.dataset.id = platform.id;
    tab.appendChild(el('span', '', platform.label));
    tab.appendChild(el('span', 'tab-flag', platform.flag));
    tab.addEventListener('click', () => {
      activeId = platform.id;
      renderDetail();
    });
    rail.appendChild(tab);
  }

  for (const btn of document.querySelectorAll('.scope-switch .seg-btn')) {
    btn.addEventListener('click', () => {
      scope = btn.dataset.scope;
      for (const b of document.querySelectorAll('.scope-switch .seg-btn')) {
        b.classList.toggle('is-active', b === btn);
      }
      renderDetail();
    });
  }

  document.getElementById('copy-cmd').addEventListener('click', (event) => {
    copyText(event.currentTarget, document.getElementById('platform-cmd').textContent);
  });
  for (const id of ['copy-all-cmd', 'copy-cta-cmd']) {
    document.getElementById(id).addEventListener('click', (event) => {
      copyText(event.currentTarget, 'node bin/clean-review.mjs install');
    });
  }

  renderDetail();
}

/* ---------- Rules ---------- */

function initRules() {
  const tbody = document.getElementById('rules-tbody');
  const renderRows = (severity) => {
    clearNode(tbody);
    const items = severity === 'ALL' ? RULES_DATA : RULES_DATA.filter((r) => r.severity === severity);
    for (const rule of items) {
      const tr = el('tr');
      const idCell = el('td');
      idCell.appendChild(el('span', 'rule-id', rule.id));
      const sevCell = el('td');
      sevCell.appendChild(el('span', `sev-dot sev-${rule.severity.toLowerCase()}`, rule.severity));
      tr.appendChild(idCell);
      tr.appendChild(sevCell);
      tr.appendChild(el('td', '', rule.category));
      tr.appendChild(el('td', '', rule.scope));
      tbody.appendChild(tr);
    }
  };

  for (const btn of document.querySelectorAll('#rule-filters .seg-btn')) {
    btn.addEventListener('click', () => {
      for (const b of document.querySelectorAll('#rule-filters .seg-btn')) {
        b.classList.toggle('is-active', b === btn);
      }
      renderRows(btn.dataset.severity);
    });
  }

  renderRows('ALL');
}

/* ---------- Workflow timeline: rail fills to a reading line ---------- */

function initWorkflow() {
  const list = document.getElementById('phase-list');
  const timeline = document.getElementById('timeline');
  const fill = document.getElementById('timeline-fill');
  const cards = [];

  for (const phase of WORKFLOW_PHASES) {
    const li = el('li', 'phase-card');
    li.appendChild(el('span', 'phase-num', `Phase ${phase.step}`));
    li.appendChild(el('h3', '', phase.title));
    li.appendChild(el('p', '', phase.desc));
    list.appendChild(li);
    cards.push(li);
  }

  if (reducedMotion) {
    fill.style.setProperty('--p', '1');
    for (const card of cards) card.classList.add('is-lit');
    return () => {};
  }

  return () => {
    const line = window.innerHeight * 0.55;
    const railBox = fill.parentElement.getBoundingClientRect();
    if (railBox.top > window.innerHeight || timeline.getBoundingClientRect().bottom < 0) return;
    fill.style.setProperty('--p', clamp01((line - railBox.top) / railBox.height).toFixed(3));
    for (const card of cards) {
      card.classList.toggle('is-lit', card.getBoundingClientRect().top + 14 < line);
    }
  };
}

/* ---------- Section reveals ---------- */

function initReveals() {
  const items = document.querySelectorAll('.reveal');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    for (const item of items) item.classList.add('is-in');
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  for (const item of items) io.observe(item);
}

/* ---------- Boot ---------- */

initHeadlineTyping();
const updateScene = initScene();
const updateLoop = initRevealWorkbench();
initPlatforms();
initRules();
const updateTimeline = initWorkflow();
initReveals();

let ticking = false;
const frame = () => {
  ticking = false;
  updateScene();
  updateLoop();
  updateTimeline();
};
const requestFrame = () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(frame);
  }
};
window.addEventListener('scroll', requestFrame, { passive: true });
window.addEventListener('resize', requestFrame);
frame();
