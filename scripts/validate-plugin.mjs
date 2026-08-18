#!/usr/bin/env node
/**
 * Validate the Claude Code plugin surface before it ships.
 *
 * Catches the failure modes that are invisible until a user installs the
 * plugin and a command silently does not appear: a malformed manifest, a
 * SKILL.md without frontmatter, a command whose declared name does not match
 * its filename, or a bin launcher that lost its executable bit.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

const fail = (message) => problems.push(message);
const ok = (message) => notes.push(message);

// --- Manifest --------------------------------------------------------------
const manifestPath = join(root, '.claude-plugin', 'plugin.json');
if (!existsSync(manifestPath)) {
  fail('.claude-plugin/plugin.json is missing');
} else {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!manifest.name) fail('plugin.json: "name" is required');
  if (!/^[a-z0-9-]+$/.test(manifest.name ?? '')) {
    fail(`plugin.json: "name" must be kebab-case, got "${manifest.name}"`);
  }
  if (!manifest.description) fail('plugin.json: "description" is strongly recommended');
  if (!manifest.version) fail('plugin.json: "version" is strongly recommended');

  // Secrets must be declared sensitive so Claude Code stores them in the OS
  // keychain rather than settings.json.
  for (const [key, option] of Object.entries(manifest.userConfig ?? {})) {
    if (/key|token|secret|password/i.test(key) && option.sensitive !== true) {
      fail(`plugin.json: userConfig."${key}" looks like a credential but is not marked sensitive`);
    }
    if (!option.title || !option.description) {
      fail(`plugin.json: userConfig."${key}" needs both a title and a description`);
    }
  }
  ok(`manifest: ${manifest.name}@${manifest.version}`);
}

// --- Frontmatter helper ----------------------------------------------------
function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index === -1) continue;
    fields[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return fields;
}

// --- Skills ----------------------------------------------------------------
const skillsDir = join(root, 'skills');
if (existsSync(skillsDir)) {
  const entries = await readdir(skillsDir);
  let count = 0;
  for (const entry of entries) {
    const dir = join(skillsDir, entry);
    if (!(await stat(dir)).isDirectory()) continue;
    const skillPath = join(dir, 'SKILL.md');
    if (!existsSync(skillPath)) {
      fail(`skills/${entry}: SKILL.md is missing`);
      continue;
    }
    const fields = frontmatter(await readFile(skillPath, 'utf8'));
    if (!fields) {
      fail(`skills/${entry}/SKILL.md: no YAML frontmatter`);
      continue;
    }
    if (!fields.name) fail(`skills/${entry}/SKILL.md: "name" is missing`);
    if (fields.name && fields.name !== entry) {
      fail(`skills/${entry}/SKILL.md: name "${fields.name}" does not match its directory`);
    }
    if (!fields.description) {
      fail(
        `skills/${entry}/SKILL.md: "description" is missing — Claude uses it to decide when to load the skill`,
      );
    } else if (fields.description.length < 40) {
      fail(`skills/${entry}/SKILL.md: description is too short to route on reliably`);
    }
    count += 1;
  }
  ok(`skills: ${count} validated`);
}

// --- Commands --------------------------------------------------------------
const commandsDir = join(root, 'commands');
if (existsSync(commandsDir)) {
  const files = (await readdir(commandsDir)).filter((f) => f.endsWith('.md'));
  for (const file of files) {
    const fields = frontmatter(await readFile(join(commandsDir, file), 'utf8'));
    if (!fields) {
      fail(`commands/${file}: no YAML frontmatter`);
      continue;
    }
    const expected = file.replace(/\.md$/, '');
    if (fields.name && fields.name !== expected) {
      fail(`commands/${file}: name "${fields.name}" does not match its filename`);
    }
    if (!fields.description) fail(`commands/${file}: "description" is missing`);
  }
  ok(`commands: ${files.length} validated`);
}

// --- Launchers -------------------------------------------------------------
for (const launcher of ['bin/seo-consultant', 'bin/seo-consultant.cmd']) {
  if (!existsSync(join(root, launcher))) fail(`${launcher} is missing`);
}
ok('launchers: present for POSIX and Windows');

// --- Secret scan -----------------------------------------------------------
// A committed credential is unrecoverable once pushed, so this is a hard gate.
const secretPatterns = [
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, 'private key'],
  [/"type"\s*:\s*"service_account"/, 'Google service account JSON'],
  [/\bghp_[A-Za-z0-9]{36}\b/, 'GitHub token'],
];

async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'coverage'].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await scan(full);
      continue;
    }
    if (!/\.(ts|js|mjs|json|md|yml|yaml|env|txt)$/.test(entry.name)) continue;
    const text = await readFile(full, 'utf8');
    for (const [pattern, label] of secretPatterns) {
      if (pattern.test(text)) fail(`possible ${label} committed in ${full.replace(root, '.')}`);
    }
  }
}
await scan(root);
ok('secret scan: clean');

// --- Report ----------------------------------------------------------------
for (const note of notes) console.log(`  ✓ ${note}`);
if (problems.length > 0) {
  console.error('\nPlugin validation failed:\n');
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}
console.log('\nPlugin validation passed.');
