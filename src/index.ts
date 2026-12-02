/** Skill Monster library entry. The CLI, MCP connector and Desk are built on these. */
export { Workspace, defaultConfig } from './core/workspace.js';
export { hatch, listStarters, loadStarter } from './core/starters.js';
export { release, verifyRelease, servedVersion, listReleases, testSkill, BlockedError } from './core/release.js';
export { previewCorrection, fileCorrection, listCorrections, approve, decline, receiptsFor } from './core/corrections.js';
export { checkSkill, scanFolder } from './core/checkup.js';
export { scrub } from './core/scrub.js';
export { openStore } from './stores/index.js';
export { buildServer } from './mcp/server.js';
export { startDesk } from './desk/server.js';
export type * from './core/types.js';
