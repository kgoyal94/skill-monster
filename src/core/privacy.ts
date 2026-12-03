import type { Workspace } from './workspace.js';
import { licenseStatus } from './license.js';

/**
 * Strict privacy (paid edition): corrections carry no team or role, filing times are kept to
 * the day, and the Slack app forgets who reported a correction once their receipt is delivered.
 * Together that means no record can be used to watch or rank a person, which is what a German
 * works council checks under § 87(1) No. 6 BetrVG. See docs/PRIVACY.md.
 */
export function strictPrivacy(ws: Workspace): boolean {
  return ws.config.privacy?.mode === 'strict' && licenseStatus(ws).edition !== 'community';
}

/** A warning when strict mode is asked for but no paid licence is active; empty otherwise. */
export function privacyWarning(ws: Workspace): string | undefined {
  if (ws.config.privacy?.mode !== 'strict' || strictPrivacy(ws)) return undefined;
  return 'privacy: strict is set, but it is part of the paid edition and no valid licence key is active, so corrections keep the reporter\'s team and exact time. Run "skill-monster license status".';
}
