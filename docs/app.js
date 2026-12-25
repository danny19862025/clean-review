import { PLATFORMS_DATA, REVEAL_PASSES, RULES_DATA, WORKFLOW_PHASES } from './data.js';
import { clamp01, clearNode, copyText, el, reducedMotion } from './dom.js';
import { initReviewSections } from './review.js';
import { initScene } from './scene.js';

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
    // Arabic letters join, so right-to-left pages appear word by word.
    for (const c of document.documentElement.dir === 'rtl' ? [word] : word) {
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
        const delay = index === 11 ? 220 : chars[index - 1].textContent === ' ' ? 75 : 46;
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
    document.getElementById('platform-summary').textContent = tr(platform.summary);
    document.getElementById('platform-flag').textContent = platform.flag;
    document.getElementById('platform-cmd').textContent = cmd;
    document.getElementById('platform-invoke').textContent = tr(platform.invoke);

    const list = document.getElementById('platform-files');
    clearNode(list);
    const files = scope === 'project' ? platform.projectFiles : platform.globalFiles;
    for (const file of files) {
      const li = el('li');
      li.appendChild(el('span', '', file.path));
      li.appendChild(el('span', 'file-note', tr(file.note)));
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
      const row = el('tr');
      const idCell = el('td');
      idCell.appendChild(el('span', 'rule-id', rule.id));
      const sevCell = el('td');
      sevCell.appendChild(el('span', `sev-dot sev-${rule.severity.toLowerCase()}`, rule.severity));
      row.appendChild(idCell);
      row.appendChild(sevCell);
      row.appendChild(el('td', '', tr(rule.category)));
      row.appendChild(el('td', '', tr(rule.scope)));
      tbody.appendChild(row);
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

function phaseNote({ before, link, after }) {
  const anchor = el('a', '', link.text);
  anchor.href = link.href;
  anchor.target = '_blank';
  anchor.rel = 'noreferrer';
  const note = el('p', 'phase-note');
  note.append(tr(before.trim()), ' ', anchor, ' ', tr(after.trim()));
  return note;
}

function initWorkflow() {
  const list = document.getElementById('phase-list');
  const timeline = document.getElementById('timeline');
  const fill = document.getElementById('timeline-fill');
  const cards = [];

  for (const phase of WORKFLOW_PHASES) {
    const li = el('li', 'phase-card');
    li.appendChild(el('span', 'phase-num', tr('Phase {n}').replace('{n}', phase.step)));
    li.appendChild(el('h3', '', tr(phase.title)));
    li.appendChild(el('p', '', tr(phase.desc)));
    if (phase.note) li.appendChild(phaseNote(phase.note));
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
initReviewSections();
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
