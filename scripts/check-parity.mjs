#!/usr/bin/env node
/**
 * Fails when two copies of one setting disagree (audit ARCH-21, ARCH-24).
 *
 * - **The security overrides.** `package.json` `pnpm.overrides` (read by pnpm 9,
 *   which `packageManager` pins) and `pnpm-workspace.yaml` `overrides` (read by
 *   pnpm 10, which ignores the other with a warning) must hold the same pins, or
 *   a resolver upgrade silently drops some.
 * - **The Node major.** `.nvmrc` is the one place it is written. The workflows
 *   read it (`node-version-file: .nvmrc`); `engines` and the Dockerfiles'
 *   `ARG NODE_VERSION` cannot read a file, so they are compared with it here.
 *
 * `pnpm check:parity` runs this file's tests and then this check; CI runs it
 * (`ci.yml`, «Config parity»). The schema-against-migrations check is a backend
 * integration spec, since it needs a database: `tenant-schema-drift.integration.spec.ts`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The `overrides:` mapping of `pnpm-workspace.yaml`, read strictly: flat
 * `name: version` lines, comments and blank lines. Anything else under it is
 * refused rather than guessed at, so a shape this does not understand fails CI
 * instead of passing it.
 */
export function workspaceOverrides(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  const start = lines.findIndex((line) => /^overrides:\s*(#.*)?$/.test(line));
  if (start < 0) throw new Error('pnpm-workspace.yaml has no top-level `overrides:` block');
  const overrides = {};
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    if (!/^\s/.test(line)) break; // the next top-level key
    const match = /^ {2}(["']?)([^\s:"'#]+)\1:\s+(["']?)([^\s"'#]+)\3\s*(#.*)?$/.exec(line);
    if (!match) throw new Error(`pnpm-workspace.yaml overrides: cannot read the line «${line.trim()}»`);
    overrides[match[2]] = match[4];
  }
  return overrides;
}

/** Each pin that differs between the two copies, as a sentence. */
export function overridesDrift(fromPackageJson, fromWorkspace) {
  const problems = [];
  const names = [...new Set([...Object.keys(fromPackageJson), ...Object.keys(fromWorkspace)])].sort();
  for (const name of names) {
    const a = fromPackageJson[name];
    const b = fromWorkspace[name];
    if (a === b) continue;
    if (a === undefined) problems.push(`override ${name}: in pnpm-workspace.yaml (${b}) but not in package.json pnpm.overrides`);
    else if (b === undefined) problems.push(`override ${name}: in package.json pnpm.overrides (${a}) but not in pnpm-workspace.yaml`);
    else problems.push(`override ${name}: package.json pins ${a}, pnpm-workspace.yaml pins ${b}`);
  }
  return problems;
}

/** How a Dockerfile's `FROM` names the ARG: Docker's syntax, spelled out so it is not read as a JavaScript template. */
export const NODE_VERSION_REF = '$' + '{NODE_VERSION}';

/**
 * Every place the Node major is written, against `.nvmrc`.
 *
 * @param {{ nvmrc: string, engines: string | undefined, dockerfiles: Record<string, string>, workflows: Record<string, string> }} input
 */
export function nodeVersionDrift({ nvmrc, engines, dockerfiles, workflows }) {
  const problems = [];
  const major = nvmrc.trim();
  if (!/^\d+$/.test(major)) return [`.nvmrc must hold one Node major (like 24), not «${major}»`];

  if (engines !== `>=${major}`) problems.push(`package.json engines.node is «${engines}», expected «>=${major}» (.nvmrc)`);

  for (const [path, text] of Object.entries(dockerfiles)) {
    const arg = /^ARG NODE_VERSION=(\S+)\s*$/m.exec(text);
    if (!arg) problems.push(`${path}: no \`ARG NODE_VERSION=${major}\` before its first FROM`);
    else if (arg[1] !== major) problems.push(`${path}: ARG NODE_VERSION=${arg[1]}, expected ${major} (.nvmrc)`);
    for (const from of text.matchAll(/^FROM\s+node:(\S+)/gm)) {
      if (!from[1].startsWith(NODE_VERSION_REF)) problems.push(`${path}: «FROM node:${from[1]}» names its own version; use node:${NODE_VERSION_REF}-…`);
    }
  }

  for (const [path, text] of Object.entries(workflows)) {
    for (const hit of text.matchAll(/^\s*node-version:\s*(\S+)/gm)) {
      problems.push(`${path}: «node-version: ${hit[1]}»; use «node-version-file: .nvmrc»`);
    }
    const setups = [...text.matchAll(/uses:\s*actions\/setup-node@/g)].length;
    const fromFile = [...text.matchAll(/node-version-file:\s*\.nvmrc\b/g)].length;
    if (setups !== fromFile) problems.push(`${path}: ${setups} setup-node step(s), ${fromFile} reading .nvmrc`);
  }
  return problems;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const read = (path) => readFileSync(join(root, path), 'utf8');
  const pkg = JSON.parse(read('package.json'));

  const dockerfiles = {};
  for (const app of readdirSync(join(root, 'apps'))) {
    try {
      dockerfiles[`apps/${app}/Dockerfile`] = read(`apps/${app}/Dockerfile`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const workflowDir = join(root, '.github', 'workflows');
  const workflows = {};
  for (const name of readdirSync(workflowDir).filter((n) => /\.ya?ml$/.test(n))) {
    workflows[relative(root, join(workflowDir, name)).split('\\').join('/')] = readFileSync(join(workflowDir, name), 'utf8');
  }

  const problems = [
    ...overridesDrift(pkg.pnpm?.overrides ?? {}, workspaceOverrides(read('pnpm-workspace.yaml'))),
    ...nodeVersionDrift({ nvmrc: read('.nvmrc'), engines: pkg.engines?.node, dockerfiles, workflows }),
  ];
  if (problems.length > 0) {
    console.error(`Config parity: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(
    `Config parity: ${Object.keys(pkg.pnpm?.overrides ?? {}).length} overrides match; Node ${read('.nvmrc').trim()} in engines, ${Object.keys(dockerfiles).length} Dockerfiles and ${Object.keys(workflows).length} workflows`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
