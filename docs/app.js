import { PLATFORMS_DATA, REVEAL_PASSES, RULES_DATA, WORKFLOW_PHASES } from './data.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function renderPass(passIndex) {
  const pass = REVEAL_PASSES[passIndex];
  const linesEl = document.getElementById('code-lines');
  const statusEl = document.getElementById('diff-status');
  const scoreEl = document.getElementById('score-value');
  const fillEl = document.getElementById('score-fill');
  const gateEl = document.getElementById('gate-state');
  const verifyEl = document.getElementById('verify-list');
  const findingEl = document.getElementById('finding-list');

  statusEl.textContent = pass.status;
  scoreEl.textContent = String(pass.score);
  fillEl.style.width = `${pass.score}%`;
  fillEl.style.backgroundColor = pass.passed ? '#4cc38a' : pass.score >= 80 ? '#e08a3c' : '#e5484d';

  gateEl.textContent = pass.passed ? 'Pass' : 'Fail';
  gateEl.className = `gate-state ${pass.passed ? 'is-pass' : 'is-fail'}`;

  document.getElementById('count-critical').textContent = String(pass.counts.critical);
  document.getElementById('count-high').textContent = String(pass.counts.high);
  document.getElementById('count-medium').textContent = String(pass.counts.medium);
  document.getElementById('count-low').textContent = String(pass.counts.low);

  clearNode(linesEl);
  for (const line of pass.lines) {
    const row = el('div', `code-row${line.state === 'flagged' ? ' is-flagged' : line.state === 'fixed' ? ' is-fixed' : ''}`);
    row.appendChild(el('span', 'line-num', String(line.n)));
    row.appendChild(el('span', `line-code${line.muted ? ' is-muted' : ''}`, line.text || ' '));
    if (line.tag) {
      row.appendChild(el('span', `line-tag ${line.state === 'flagged' ? 'is-fail' : 'is-ok'}`, line.tag));
    }
    linesEl.appendChild(row);
  }

  clearNode(verifyEl);
  for (const item of pass.verify) {
    const li = el('li', 'verify-item');
    li.appendChild(el('span', '', item.name));
    li.appendChild(el('span', item.ok ? 'status-pass' : 'status-fail', item.ok ? `PASS (${item.detail})` : `FAIL (${item.detail})`));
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
}

function initRevealWorkbench() {
  let timerIds = [];
  const stopReplay = () => {
    for (const id of timerIds) clearTimeout(id);
    timerIds = [];
  };

  for (const btn of document.querySelectorAll('.reveal-controls .seg-btn')) {
    btn.addEventListener('click', () => {
      stopReplay();
      renderPass(Number(btn.dataset.pass));
    });
  }

  document.getElementById('replay-reveal').addEventListener('click', () => {
    stopReplay();
    renderPass(0);
    timerIds.push(setTimeout(() => renderPass(1), 950));
    timerIds.push(setTimeout(() => renderPass(2), 1950));
  });

  renderPass(0);
}

function copyText(button, text) {
  if (!navigator.clipboard) return;
  const prev = button.textContent;
  navigator.clipboard.writeText(text).then(
    () => {
      button.textContent = 'Copied';
      setTimeout(() => {
        button.textContent = prev;
      }, 1400);
    },
    () => {
      button.textContent = 'Select manually';
      setTimeout(() => {
        button.textContent = prev;
      }, 1600);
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
    tab.role = 'tab';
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

  document.getElementById('copy-all-cmd').addEventListener('click', (event) => {
    copyText(event.currentTarget, 'node bin/clean-review.mjs install');
  });

  renderDetail();
}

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

function initWorkflow() {
  const list = document.getElementById('phase-list');
  for (const phase of WORKFLOW_PHASES) {
    const li = el('li', 'phase-card');
    li.appendChild(el('span', 'phase-num', phase.step));
    const body = el('div');
    body.appendChild(el('h3', '', phase.title));
    body.appendChild(el('p', '', phase.desc));
    li.appendChild(body);
    list.appendChild(li);
  }
}

function initHeadlineTyping() {
  const headline = document.getElementById('hero-headline');
  const output = document.getElementById('typed-headline');
  const caret = document.getElementById('typing-caret');
  if (!headline || !output || !caret) return;

  const fullText = 'Code review that runs the build';
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    output.textContent = fullText;
    return;
  }

  let timerId = null;

  const play = () => {
    if (timerId !== null) clearTimeout(timerId);
    output.textContent = '';
    caret.className = 'typing-caret is-typing';

    let index = 0;
    const step = () => {
      index += 1;
      output.textContent = fullText.slice(0, index);
      if (index < fullText.length) {
        const delay = index === 11 ? 220 : fullText[index - 1] === ' ' ? 75 : 46;
        timerId = setTimeout(step, delay);
      } else {
        timerId = null;
        caret.className = 'typing-caret is-settling';
      }
    };

    timerId = setTimeout(step, 180);
  };

  headline.addEventListener('click', play);
  play();
}

function initCompanion() {
  const copyBtn = document.getElementById('copy-design-scout');
  const cmdNode = document.getElementById('design-scout-cmd');
  if (!copyBtn || !cmdNode) return;
  copyBtn.addEventListener('click', (event) => {
    copyText(event.currentTarget, cmdNode.textContent);
  });
}

initHeadlineTyping();
initRevealWorkbench();
initPlatforms();
initRules();
initWorkflow();
initCompanion();
