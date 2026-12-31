// test/docsReview.test.mjs runs clean-review on these files and checks everything shown here.
export const REVIEW_EXAMPLE = {
  before: {
    'src/api/orders.ts': [
      'export async function getOrder(req: Request) {',
      '  const user = await requireUser(req);',
      '  const order = await orders.find(req.params.id);',
      '  if (order.userId !== user.id) throw new Forbidden();',
      '  return order;',
      '}',
    ],
  },
  after: {
    'src/api/orders.ts': [
      'export async function getOrder(req: Request) {',
      '  const order = await orders.find(req.params.id);',
      '  return toOrderView(order);',
      '}',
    ],
    'src/api/orderView.ts': [
      'export const toOrderView = ({ id, total }: Order) => ({ id, total });',
    ],
  },
  answer: {
    summary: 'Returns a trimmed view of an order instead of the full record.',
    files: [
      { file: 'src/api/orders.ts', summary: 'Drops the sign-in and owner checks.' },
      { file: 'src/api/orderView.ts', summary: 'New helper that keeps the id and total.' },
    ],
    findings: [
      {
        file: 'src/api/orders.ts',
        line: 2,
        severity: 'CRITICAL',
        rule: 'missing-auth-check',
        title: 'Anyone can read any order',
        detail: 'The sign-in and owner checks were removed, so a signed-out visitor who guesses an id gets the order.',
        fix: 'Restore both checks before returning the order.',
      },
      {
        file: 'src/api/orders.ts',
        line: 52,
        severity: 'HIGH',
        title: 'Cache is never cleared',
        detail: 'Entries stay in memory.',
        fix: 'Clear old entries.',
      },
    ],
  },
  shownFile: 'src/api/orders.ts',
  diff: [
    { kind: ' ', line: 1, text: 'export async function getOrder(req: Request) {' },
    { kind: '-', line: null, text: '  const user = await requireUser(req);' },
    { kind: ' ', line: 2, text: '  const order = await orders.find(req.params.id);' },
    { kind: '-', line: null, text: '  if (order.userId !== user.id) throw new Forbidden();' },
    { kind: '-', line: null, text: '  return order;' },
    { kind: '+', line: 3, text: '  return toOrderView(order);' },
    { kind: ' ', line: 4, text: '}' },
  ],
  effort: '1/5 (5 changed lines in 2 files)',
  walkthrough: [
    { file: 'src/api/orders.ts', lines: '+1 -3' },
    { file: 'src/api/orderView.ts', lines: '+1 -0' },
  ],
  rejectedReason: 'src/api/orders.ts line 52 is not part of the change',
  fixPrompt: [
    'In src/api/orders.ts:2: Anyone can read any order',
    'The sign-in and owner checks were removed, so a signed-out visitor who guesses an id gets the order.',
    'Suggested fix: Restore both checks before returning the order.',
    'First confirm the problem exists in the current code. Keep the change minimal, add a test if behaviour changes, then run the project tests and clean-review check --strict on the same scope.',
  ].join('\n\n'),
  followUp: [
    '## Findings from the last review',
    '- CRITICAL src/api/orders.ts:2 `missing-auth-check` Anyone can read any order',
    '### src/api/orderView.ts (added, +1 -0, unchanged since the last review)',
  ],
  skippedFile: 'package-lock.json',
  coverage: [
    'Coverage: 2 of 2 files described by the reviewer, 1 not reviewed',
    '- package-lock.json',
  ],
};

export const CONFIG_EXAMPLE = `{
  "ignore": ["generated/"],
  "rules": { "async-foreach": "HIGH" },
  "instructions": [
    {
      "path": "src/api/**",
      "text": "Every route must check sign-in."
    }
  ],
  "checks": [
    {
      "id": "no-moment",
      "pattern": "from 'moment'",
      "severity": "MEDIUM",
      "message": "Use date-fns instead"
    }
  ]
}`;

export const LEARN_EXAMPLE = {
  args: ['learn', '--rule', 'debug-leftover', '--path', 'scripts/**', '--reason', 'These scripts print on purpose'],
  command: 'clean-review learn --rule debug-leftover --path "scripts/**" --reason "These scripts print on purpose"',
  flaggedFile: 'scripts/seed.js',
  flaggedCode: 'console.log("Seeded 40 users");\n',
  scanNote: '1 muted by learnings (clean-review learn --list)',
};
