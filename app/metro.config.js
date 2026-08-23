/**
 * Metro config for an npm-workspaces monorepo.
 *
 * Without this, Metro only watches `app/` and the shared `@vaelen/agent` core resolves to
 * nothing — the app fails to bundle with an unhelpful "module not found". Two changes are
 * required: watch the repo root so the core's source is seen, and tell Metro where node
 * modules actually live, since npm hoists them to the root rather than into `app/`.
 */

const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

// The agent core is TypeScript source, not a built package, so Metro has to watch and
// transpile it like any other app file.
config.watchFolders = [workspaceRoot];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// Prefer the root copy of a hoisted dependency. Two copies of React in one bundle is a
// classic monorepo failure and produces baffling hook errors rather than a clear message.
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
