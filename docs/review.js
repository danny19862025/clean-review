import { CONFIG_EXAMPLE, LEARN_EXAMPLE, REVIEW_EXAMPLE } from './review-data.js';
import { copyText, el } from './dom.js';

function renderDiff() {
  const [finding] = REVIEW_EXAMPLE.answer.findings;
  const list = document.getElementById('review-diff');
  for (const row of REVIEW_EXAMPLE.diff) {
    const state = row.kind === '-' ? ' is-flagged' : row.kind === '+' ? ' is-fixed' : '';
    const item = el('div', `code-row${state}`);
    item.appendChild(el('span', 'line-num', row.line === null ? '' : String(row.line)));
    item.appendChild(el('span', `line-code${row.kind === '-' ? ' is-muted' : ''}`, `${row.kind} ${row.text}`));
    if (row.line === finding.line) item.appendChild(el('span', 'line-tag is-fail', 'finding'));
    list.appendChild(item);
  }
}

function renderWalkthrough() {
  const list = document.getElementById('report-files');
  for (const { file, lines } of REVIEW_EXAMPLE.walkthrough) {
    const summary = REVIEW_EXAMPLE.answer.files.find((f) => f.file === file).summary;
    const item = el('li');
    const head = el('div', 'report-file-head');
    head.appendChild(el('code', '', file));
    head.appendChild(el('span', 'mono-meta tabular', lines));
    item.appendChild(head);
    item.appendChild(el('p', '', summary));
    list.appendChild(item);
  }
}

function setText(id, text) {
  document.getElementById(id).textContent = text;
}

// Browsers break lines after hyphens, which would split flags such as --reason.
function renderCommand(id, command) {
  const target = document.getElementById(id);
  for (const part of command.split(/([\w-]*-[\w-]+)/)) {
    target.appendChild(el('span', part.includes('-') ? 'keep-together' : '', part));
  }
}

function onCopy(id, text) {
  document.getElementById(id).addEventListener('click', (event) => copyText(event.currentTarget, text));
}

export function initReviewSections() {
  const { answer, effort, rejectedReason, fixPrompt, followUp, coverage } = REVIEW_EXAMPLE;
  const [finding, rejected] = answer.findings;

  renderDiff();
  renderWalkthrough();
  setText('report-summary', answer.summary);
  setText('report-effort', `Effort ${effort}`);
  setText('report-severity', finding.severity);
  setText('report-title', finding.title);
  setText('report-location', `${finding.file}:${finding.line}`);
  setText('report-detail', finding.detail);
  setText('report-fix', finding.fix);
  setText('report-prompt', fixPrompt);
  setText('report-rejected-title', rejected.title);
  setText('report-rejected-reason', rejectedReason);
  onCopy('copy-prompt', fixPrompt);
  setText('follow-up-example', followUp.join('\n\n'));
  setText('coverage-example', coverage.join('\n'));

  setText('config-example', CONFIG_EXAMPLE);
  renderCommand('learn-command', LEARN_EXAMPLE.command);
  renderCommand('learn-note', LEARN_EXAMPLE.scanNote);
  onCopy('copy-config', CONFIG_EXAMPLE);
  onCopy('copy-learn', LEARN_EXAMPLE.command);
}
