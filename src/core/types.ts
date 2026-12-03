export type StoreConfig =
  | { type: 'git' }
  | { type: 'folder'; path: string }
  | { type: 'notion'; root_page: string; token_env?: string }
  | { type: 'airtable'; base: string; table: string; token_env?: string }
  | { type: 'confluence'; site: string; space: string; parent_page?: string; token_env?: string; email_env?: string };

export interface ModelConfig {
  /** Display name used in works-on tables, e.g. "Claude". */
  name: string;
  provider: 'anthropic' | 'openai' | 'gemini' | 'openai-compatible' | 'command' | 'answers' | 'offline';
  /** Vendor model id, e.g. the one your company approved. */
  model: string;
  /** Environment variable that holds the key. Keys are never written to disk. */
  key_env?: string;
  /** For openai-compatible endpoints (Llama, Azure, local gateways). */
  base_url?: string;
  /**
   * For provider "command": a program that reads the prompt on stdin and prints the answer,
   * e.g. ["claude", "-p", "--system-prompt-file", "{system_file}"]. "{system_file}" is replaced
   * with a temporary file holding the system prompt; without it, the system prompt is sent
   * on stdin ahead of the question. Lets guard tests run on a login you already have.
   */
  command?: string[];
  /** provider "answers": answers come from a file (test --emit-prompts, then --answers). Nothing is called. */
  /** Seconds before a command answer times out. Default 180. */
  timeout?: number;
}

export interface WorkspaceConfig {
  org: string;
  rung: 0 | 1 | 2 | 3;
  curator: string;
  store: StoreConfig;
  models: ModelConfig[];
  /** Optional head count per model, used only to word receipts ("live for 38 people"). */
  audience?: Record<string, number>;
  sharing: { monthly_count: boolean; share_invitations: boolean };
  scrub: { names: string[]; extra_patterns?: string[] };
  /** Folder for the private signing key, if not ~/.config/skill-monster/keys. "~" is allowed. */
  keys_dir?: string;
  /** Serve a version to a model that was never tested on it. Default false. */
  allow_untested?: boolean;
  /** The self-hosted Slack app (paid edition, @reborn-industries/skill-monster-enterprise). Tokens come from SLACK_BOT_TOKEN and SLACK_APP_TOKEN, never this file. */
  slack?: SlackConfig;
  /**
   * Named check programs that guard tests can call with expect.check, e.g. a SQL parser or a
   * linter: { sql-parses: ["python3", "checks/sql_parses.py"] }. The answer arrives on stdin;
   * "{answer_file}" and "{golden_file}" are replaced with file paths. Exit 0 passes; anything
   * else fails, with the last line of output as the reason. Only programs named here can run,
   * so a test file in a shared store can't start one on its own. Runs from the workspace folder.
   */
  checks?: Record<string, string[]>;
  /** Paid edition. "strict" keeps corrections from pointing at a person, for works councils and GDPR. */
  privacy?: { mode: 'standard' | 'strict' };
  /** A pilot's dates and the success criteria both sides agreed in writing. Read by "pilot report". */
  pilot?: PilotConfig;
}

export interface PilotConfig {
  /** YYYY-MM-DD, day 0 of the pilot. */
  start: string;
  /** Length in days. Default 60. */
  days?: number;
  criteria: {
    /** Skills with a release that at least one model passes. */
    skills_live?: number;
    /** People the skills reach, summed from audience:. */
    users?: number;
    /** Corrections approved or declined since day 0. */
    corrections_closed?: number;
    /** Median working days from a correction being filed to it being closed. */
    median_days_to_close?: number;
    /** Every skill's latest release passes its guard tests on every model it was tested on. */
    all_models_passing?: boolean;
  };
}

export interface SlackConfig {
  /** Slack user id → the name that signs releases. Only these people can approve or decline from Slack. Empty: nobody can. */
  curators?: Record<string, string>;
  /** Channel id for the Monday digest. Omit to DM each curator instead. */
  digest_channel?: string;
  /** Channel id a curator can post release notes to, after choosing to. */
  release_channel?: string;
  /** When the digest goes out, in the server's time zone. Default "mon 09:00". "off" turns it off. */
  digest_at?: string;
  /** Where people in Slack can open the Desk, e.g. your internal URL. Default http://localhost:4747. */
  desk_url?: string;
  /** Your install page (in your repo or wiki), linked from release notes. */
  install_url?: string;
  /** The "set up your own" page. Only a source tag such as from=receipt is added, never a name or id. */
  setup_url?: string;
  /** Answer only this Slack workspace (team id). */
  team_id?: string;
}

export interface SkillMeta {
  name: string;
  title: string;
  version: string;
  owner: string;
  description: string;
  starter?: string;
  sections: string[];
  /** Teams that use this skill, for receipts and the install note. */
  teams?: string[];
}

export interface GuardTest {
  id: string;
  question: string;
  /** Load the question from this file in the skill's tests/ folder instead, e.g. a real input to translate. */
  question_file?: string;
  expect: {
    /** "code": grade only the first fenced code block of the answer (for skills that write code or config). */
    extract?: 'code';
    /** A known-good output in the skill's tests/ folder. The answer must match it, ignoring whitespace differences. */
    golden?: string;
    /** Name of a program under checks: in skill-monster.yaml that must accept the answer, e.g. a validator. */
    check?: string;
    /** Every group must match: each group is a list of acceptable phrasings (any one counts). */
    include?: string[][];
    /** None of these may appear in the answer. */
    exclude?: string[];
    /** Optional plain-language rubric checked by the same model as a judge. */
    rubric?: string;
  };
  /** Filled in when tests load: the golden file's text. Never written back. */
  golden_text?: string;
  added_from?: string;
  /** The test checks that this topic is still a visible blank. Check-up warns once the content defines it. */
  blank?: string;
  verified_on?: string;
  seeded?: boolean;
}

export interface TestOutcome { id: string; pass: boolean; reason: string; answer?: string }
export interface ModelResult { model: string; provider: string; pass: number; total: number; failed: string[]; outcomes: TestOutcome[]; skipped?: string; note?: string }

export type CorrectionStatus = 'open' | 'approved' | 'declined' | 'snoozed';
export interface Correction {
  id: string;
  skill: string;
  version: string;
  question: string;
  answer_excerpt: string;
  what_was_wrong: string;
  suggested_rule: string;
  reporter_role: string;
  /** Opaque token the reporter's assistant keeps, to collect the receipt later. No name. */
  receipt_token: string;
  created_at: string;
  status: CorrectionStatus;
  removed: string[];
  votes: { role: string; vote: 1 | -1; note?: string }[];
  resolution?: { version?: string; note?: string; decided_at: string; decided_by: string };
}

export interface ReleaseRecord {
  skill: string;
  version: string;
  previous?: string;
  changelog: string;
  corrections: string[];
  files: Record<string, string>;
  works_on: Record<string, { pass: number; total: number; failed: string[]; tested: boolean }>;
  store: string;
  signed_by: string;
  signed_at: string;
  key_id: string;
  signature?: string;
}

export interface Receipt {
  correction: string;
  receipt_token: string;
  skill: string;
  version: string;
  message: string;
  works_on: string[];
  held: string[];
  live_for?: number;
  waiting?: number;
  created_at: string;
  delivered?: boolean;
}
