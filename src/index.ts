/** Skill Monster library entry. The CLI, MCP connector, Desk and the paid edition are built on these. */
export { Workspace, defaultConfig, readYaml, writeYaml, readJson, writeJson, nowIso } from './core/workspace.js';
export { hatch, listStarters, loadStarter } from './core/starters.js';
export { release, verifyRelease, servedVersion, listReleases, testSkill, BlockedError } from './core/release.js';
export { previewCorrection, fileCorrection, listCorrections, getCorrection, saveCorrection, clusters, vote, approve, decline, receiptsFor, type CorrectionInput, type ApproveInput } from './core/corrections.js';
export { checkSkill, scanFolder } from './core/checkup.js';
export { loadSkill, loadTests } from './core/skill.js';
export { scrub } from './core/scrub.js';
export { openStore } from './stores/index.js';
export { ask, type Chat } from './providers/index.js';
export { licenseStatus, editionName, type Edition, type LicenseStatus, type LicensePayload } from './core/license.js';
export { strictPrivacy } from './core/privacy.js';
export { buildPilotReport, pilotMarkdown, workingDays, type PilotReport } from './core/pilot.js';
export { buildReport } from './core/report.js';
export { VERSION } from './core/version.js';
export { loadExtension, resolveExtension, EXTENSION_PACKAGE, type Extension, type ExtensionCommand, type ExtensionContext } from './core/extension.js';
export { buildServer } from './mcp/server.js';
export { startDesk } from './desk/server.js';
export type * from './core/types.js';
