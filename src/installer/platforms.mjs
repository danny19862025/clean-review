import path from 'node:path';

// Also identifies command files written by clean-review, including versions before this constant
// existed. Changing the text would orphan those installs.
export const COMMAND_DESCRIPTION =
  'Run CodeRabbit-style bug audit, anti-vibe-code cleanup, and re-run verification loop';

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trimStart();
}

export function buildSlashCommand(skillText) {
  return [
    '---',
    `description: ${COMMAND_DESCRIPTION}`,
    '---',
    '',
    stripFrontmatter(skillText),
  ].join('\n');
}

function buildCursorRule(rulesText) {
  return [
    '---',
    'description: Human-quality engineering standards (anti-vibe-code)',
    'globs:',
    'alwaysApply: true',
    '---',
    '',
    rulesText.trimStart(),
  ].join('\n');
}

function buildWindsurfRule(rulesText) {
  return ['---', 'trigger: always_on', '---', '', rulesText.trimStart()].join('\n');
}

function buildCopilotInstructions(rulesText) {
  return ['---', 'applyTo: "**"', '---', '', rulesText.trimStart()].join('\n');
}

function buildCopilotPrompt(skillText) {
  return [
    '---',
    'mode: agent',
    `description: ${COMMAND_DESCRIPTION}`,
    '---',
    '',
    stripFrontmatter(skillText),
  ].join('\n');
}

function buildPluginJson() {
  return `${JSON.stringify(
    {
      name: 'clean-review',
      description: 'Anti-vibe-code engineering rules and CodeRabbit-style bug review + re-run skill',
    },
    null,
    2
  )}\n`;
}

export const PLATFORMS = [
  {
    id: 'claude',
    label: 'Claude Code',
    flag: '--claude',
    summary: 'CLAUDE.md rules, SKILL.md, and /review command',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const root = projectDir ? path.join(projectDir, '.claude') : path.join(homeDir, '.claude');
      return {
        install: [
          { op: 'block', path: path.join(root, 'CLAUDE.md'), content: rulesText },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
          { op: 'write', path: path.join(root, 'commands', 'review.md'), shared: true, content: buildSlashCommand(skillText) },
        ],
        uninstall: [
          { op: 'block', path: path.join(root, 'CLAUDE.md') },
          { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
          { op: 'file', path: path.join(root, 'commands', 'review.md'), shared: true },
        ],
      };
    },
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    flag: '--antigravity',
    summary: 'Plugin bundle with always-on AGENTS.md rules and SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const root = projectDir
        ? path.join(projectDir, '.agents', 'plugins', 'clean-review')
        : path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review');
      return {
        install: [
          { op: 'write', path: path.join(root, 'plugin.json'), content: buildPluginJson() },
          { op: 'write', path: path.join(root, 'rules', 'AGENTS.md'), content: rulesText },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
        ],
        uninstall: [{ op: 'dir', path: root }],
      };
    },
  },
  {
    id: 'codex',
    label: 'OpenAI Codex CLI',
    flag: '--codex',
    summary: 'AGENTS.md rules and .codex/skills/clean-review/SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const rulesPath = projectDir
        ? path.join(projectDir, 'AGENTS.md')
        : path.join(homeDir, '.codex', 'AGENTS.md');
      const skillDir = projectDir
        ? path.join(projectDir, '.codex', 'skills', 'clean-review')
        : path.join(homeDir, '.codex', 'skills', 'clean-review');
      return {
        install: [
          { op: 'block', path: rulesPath, content: rulesText },
          { op: 'write', path: path.join(skillDir, 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'block', path: rulesPath },
          { op: 'dir', path: skillDir },
        ],
      };
    },
  },
  {
    id: 'grok',
    label: 'xAI Grok CLI',
    flag: '--grok',
    summary: 'GROK.md rules, SKILL.md, and /review command',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const root = projectDir ? path.join(projectDir, '.grok') : path.join(homeDir, '.grok');
      return {
        install: [
          { op: 'block', path: path.join(root, 'GROK.md'), content: rulesText },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
          { op: 'write', path: path.join(root, 'commands', 'review.md'), shared: true, content: buildSlashCommand(skillText) },
        ],
        uninstall: [
          { op: 'block', path: path.join(root, 'GROK.md') },
          { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
          { op: 'file', path: path.join(root, 'commands', 'review.md'), shared: true },
        ],
      };
    },
  },
  {
    id: 'gemini',
    label: 'Gemini CLI',
    flag: '--gemini',
    summary: 'GEMINI.md rules and .gemini/skills/clean-review/SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const rulesPath = projectDir
        ? path.join(projectDir, 'GEMINI.md')
        : path.join(homeDir, '.gemini', 'GEMINI.md');
      const skillDir = projectDir
        ? path.join(projectDir, '.gemini', 'skills', 'clean-review')
        : path.join(homeDir, '.gemini', 'skills', 'clean-review');
      return {
        install: [
          { op: 'block', path: rulesPath, content: rulesText },
          { op: 'write', path: path.join(skillDir, 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'block', path: rulesPath },
          { op: 'dir', path: skillDir },
        ],
      };
    },
  },
  {
    id: 'cursor',
    label: 'Cursor',
    flag: '--cursor',
    summary: 'Always-apply .mdc rule and .cursor/skills/clean-review/SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const root = projectDir ? path.join(projectDir, '.cursor') : path.join(homeDir, '.cursor');
      return {
        install: [
          { op: 'write', path: path.join(root, 'rules', 'clean-review.mdc'), content: buildCursorRule(rulesText) },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'file', path: path.join(root, 'rules', 'clean-review.mdc') },
          { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
        ],
      };
    },
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    flag: '--windsurf',
    summary: 'Always-on rules, /review workflow, and SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      if (projectDir) {
        const root = path.join(projectDir, '.windsurf');
        return {
          install: [
            { op: 'write', path: path.join(root, 'rules', 'clean-review.md'), content: buildWindsurfRule(rulesText) },
            { op: 'write', path: path.join(root, 'workflows', 'review.md'), shared: true, content: buildSlashCommand(skillText) },
            { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
          ],
          uninstall: [
            { op: 'file', path: path.join(root, 'rules', 'clean-review.md') },
            { op: 'file', path: path.join(root, 'workflows', 'review.md'), shared: true },
            { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
          ],
        };
      }
      const globalRules = path.join(homeDir, '.codeium', 'windsurf', 'memories', 'global_rules.md');
      const skillDir = path.join(homeDir, '.windsurf', 'skills', 'clean-review');
      return {
        install: [
          { op: 'block', path: globalRules, content: rulesText },
          { op: 'write', path: path.join(skillDir, 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'block', path: globalRules },
          { op: 'dir', path: skillDir },
        ],
      };
    },
  },
  {
    id: 'copilot',
    label: 'GitHub Copilot',
    flag: '--copilot',
    summary: 'copilot-instructions.md, scoped .instructions.md, and review prompt',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      if (projectDir) {
        const gh = path.join(projectDir, '.github');
        return {
          install: [
            { op: 'block', path: path.join(gh, 'copilot-instructions.md'), content: rulesText },
            {
              op: 'write',
              path: path.join(gh, 'instructions', 'clean-review.instructions.md'),
              content: buildCopilotInstructions(rulesText),
            },
            {
              op: 'write',
              path: path.join(gh, 'prompts', 'review.prompt.md'), shared: true,
              content: buildCopilotPrompt(skillText),
            },
          ],
          uninstall: [
            { op: 'block', path: path.join(gh, 'copilot-instructions.md') },
            { op: 'file', path: path.join(gh, 'instructions', 'clean-review.instructions.md') },
            { op: 'file', path: path.join(gh, 'prompts', 'review.prompt.md'), shared: true },
          ],
        };
      }
      const root = path.join(homeDir, '.copilot');
      return {
        install: [
          { op: 'block', path: path.join(root, 'copilot-instructions.md'), content: rulesText },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'block', path: path.join(root, 'copilot-instructions.md') },
          { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
        ],
      };
    },
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    flag: '--opencode',
    summary: 'AGENTS.md rules, SKILL.md, and /review command',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const rulesPath = projectDir
        ? path.join(projectDir, 'AGENTS.md')
        : path.join(homeDir, '.config', 'opencode', 'AGENTS.md');
      const root = projectDir
        ? path.join(projectDir, '.opencode')
        : path.join(homeDir, '.config', 'opencode');
      return {
        install: [
          { op: 'block', path: rulesPath, content: rulesText },
          { op: 'write', path: path.join(root, 'skills', 'clean-review', 'SKILL.md'), content: skillText },
          { op: 'write', path: path.join(root, 'commands', 'review.md'), shared: true, content: buildSlashCommand(skillText) },
        ],
        uninstall: [
          { op: 'block', path: rulesPath },
          { op: 'dir', path: path.join(root, 'skills', 'clean-review') },
          { op: 'file', path: path.join(root, 'commands', 'review.md'), shared: true },
        ],
      };
    },
  },
  {
    id: 'cline',
    label: 'Cline & Roo Code',
    flag: '--cline',
    summary: '.clinerules, .roo/rules, workflow, and SKILL.md',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      if (projectDir) {
        return {
          install: [
            { op: 'write', path: path.join(projectDir, '.clinerules', 'clean-review.md'), content: rulesText },
            { op: 'write', path: path.join(projectDir, '.roo', 'rules', 'clean-review.md'), content: rulesText },
            {
              op: 'write',
              path: path.join(projectDir, '.clinerules', 'workflows', 'review.md'), shared: true,
              content: buildSlashCommand(skillText),
            },
          ],
          uninstall: [
            { op: 'file', path: path.join(projectDir, '.clinerules', 'clean-review.md') },
            { op: 'file', path: path.join(projectDir, '.roo', 'rules', 'clean-review.md') },
            { op: 'file', path: path.join(projectDir, '.clinerules', 'workflows', 'review.md'), shared: true },
          ],
        };
      }
      return {
        install: [
          { op: 'write', path: path.join(homeDir, 'Documents', 'Cline', 'Rules', 'clean-review.md'), content: rulesText },
          { op: 'write', path: path.join(homeDir, '.cline', 'skills', 'clean-review', 'SKILL.md'), content: skillText },
        ],
        uninstall: [
          { op: 'file', path: path.join(homeDir, 'Documents', 'Cline', 'Rules', 'clean-review.md') },
          { op: 'dir', path: path.join(homeDir, '.cline', 'skills', 'clean-review') },
        ],
      };
    },
  },
  {
    id: 'agents',
    label: 'Open Agent Skills',
    flag: '--agents',
    summary: 'Cross-tool .agents/skills/clean-review/SKILL.md standard',
    plan({ homeDir, projectDir, rulesText, skillText }) {
      const skillDir = projectDir
        ? path.join(projectDir, '.agents', 'skills', 'clean-review')
        : path.join(homeDir, '.agents', 'skills', 'clean-review');
      const install = [{ op: 'write', path: path.join(skillDir, 'SKILL.md'), content: skillText }];
      const uninstall = [{ op: 'dir', path: skillDir }];
      if (projectDir) {
        install.unshift({ op: 'block', path: path.join(projectDir, 'AGENTS.md'), content: rulesText });
        uninstall.unshift({ op: 'block', path: path.join(projectDir, 'AGENTS.md') });
      }
      return { install, uninstall };
    },
  },
];

export const ALL_PLATFORM_IDS = PLATFORMS.map((p) => p.id);
export const PLATFORM_BY_ID = new Map(PLATFORMS.map((p) => [p.id, p]));
export const PLATFORM_BY_FLAG = new Map(PLATFORMS.map((p) => [p.flag, p.id]));
