import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NODE_VERSION_REF, nodeVersionDrift, overridesDrift, workspaceOverrides } from './check-parity.mjs';

const REF = NODE_VERSION_REF;

const WORKSPACE = `packages:
  - "apps/*"

# A comment above the block.
overrides:
  # A comment inside it.
  multer: ^2.5.0
  brace-expansion@1: ^1.1.18
  qs@6: 6.16.1 # a trailing comment

catalog:
  x: 1
`;

test('reads the overrides block and stops at the next top-level key', () => {
  assert.deepEqual(workspaceOverrides(WORKSPACE), { multer: '^2.5.0', 'brace-expansion@1': '^1.1.18', 'qs@6': '6.16.1' });
});

test('refuses a line it cannot read rather than skip it', () => {
  assert.throws(() => workspaceOverrides('overrides:\n  nested:\n    deeper: 1\n'), /cannot read/);
  assert.throws(() => workspaceOverrides('packages: []\n'), /no top-level/);
});

test('passes identical overrides and names each drifted pin', () => {
  const same = { multer: '^2.5.0', 'qs@6': '6.16.1' };
  assert.deepEqual(overridesDrift(same, { ...same }), []);
  assert.deepEqual(overridesDrift({ multer: '^2.5.0', lodash: '^4.18.1' }, { multer: '^2.4.0', 'qs@6': '6.16.1' }), [
    'override lodash: in package.json pnpm.overrides (^4.18.1) but not in pnpm-workspace.yaml',
    'override multer: package.json pins ^2.5.0, pnpm-workspace.yaml pins ^2.4.0',
    'override qs@6: in pnpm-workspace.yaml (6.16.1) but not in package.json pnpm.overrides',
  ]);
});

const DOCKER_OK = `ARG NODE_VERSION=24\nFROM node:${REF}-alpine AS deps\nFROM node:${REF}-alpine AS runner\n`;
const WORKFLOW_OK = '      - uses: actions/setup-node@abc # v4\n        with:\n          node-version-file: .nvmrc\n';

test('passes one Node major written everywhere', () => {
  assert.deepEqual(
    nodeVersionDrift({ nvmrc: '24\n', engines: '>=24', dockerfiles: { a: DOCKER_OK }, workflows: { w: WORKFLOW_OK } }),
    [],
  );
});

test('names every place that drifted from .nvmrc', () => {
  const problems = nodeVersionDrift({
    nvmrc: '24',
    engines: '>=20',
    dockerfiles: { a: `ARG NODE_VERSION=22\nFROM node:${REF}-alpine\n`, b: 'FROM node:20-alpine\n' },
    workflows: { w: '      - uses: actions/setup-node@abc\n        with:\n          node-version: 22\n' },
  });
  assert.deepEqual(problems, [
    'package.json engines.node is «>=20», expected «>=24» (.nvmrc)',
    'a: ARG NODE_VERSION=22, expected 24 (.nvmrc)',
    'b: no `ARG NODE_VERSION=24` before its first FROM',
    `b: «FROM node:20-alpine» names its own version; use node:${REF}-…`,
    'w: «node-version: 22»; use «node-version-file: .nvmrc»',
    'w: 1 setup-node step(s), 0 reading .nvmrc',
  ]);
});

test('refuses an .nvmrc that is not one major', () => {
  assert.deepEqual(nodeVersionDrift({ nvmrc: 'lts/*', engines: '>=24', dockerfiles: {}, workflows: {} }), [
    '.nvmrc must hold one Node major (like 24), not «lts/*»',
  ]);
});
