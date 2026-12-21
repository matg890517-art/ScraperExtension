export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  message: string;
}

export interface Condition {
  var: string;
  op: 'exists' | 'notExists' | 'eq' | 'neq' | 'contains';
  value?: string;
}

export type Action =
  // Legacy / backward-compatible actions
  | { type: 'click'; text: string }
  | { type: 'type'; text: string; value: string }
  | { type: 'wait'; ms: number }
  | { type: 'waitFor'; text: string; timeout?: number }
  // Expanded generic automation actions
  | { type: 'navigate'; url: string; waitUntil?: 'load' | 'domcontentloaded' | 'complete'; timeout?: number }
  | { type: 'clickSelector'; selector: string }
  | { type: 'typeSelector'; selector: string; value: string }
  | { type: 'waitForSelector'; selector: string; timeout?: number }
  | { type: 'select'; target: string; value: string; by?: 'label' | 'selector' }
  | { type: 'uploadFile'; selector: string; fileVar: string; fileName?: string; mimeType?: string }
  | {
      type: 'httpRequest' | 'api';
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      url: string;
      headers?: Record<string, string>;
      body?: unknown;
      formData?: Record<string, string>;
      credentials?: RequestCredentials;
      retryOn429?: boolean;
      maxRetries?: number;
      saveAs?: string;
    }
  | { type: 'extract'; selector: string; attribute?: string; saveAs: string }
  | { type: 'setVar'; name: string; value: unknown }
  | { type: 'forEach' | 'loop'; itemsVar: string; itemVar?: string; indexVar?: string; steps: Action[] }
  | { type: 'if'; condition: Condition; then: Action[]; else?: Action[] }
  | { type: 'log'; message: string; level?: LogLevel };

export type Script = Action[];

export interface SavedScript {
  id: string;
  name: string;
  description?: string;
  script: Script;
  updatedAt: number;
}

export type PresetKey = 'darehop-uploader' | 'darehop-auditor' | 'custom';

export interface PauseController {
  isPaused: () => boolean;
  waitIfPaused: (signal?: AbortSignal) => Promise<void>;
}

export interface RunOptions {
  signal?: AbortSignal;
  pause?: PauseController;
  vars?: Record<string, unknown>;
  onLog?: (level: LogLevel, message: string) => void;
  onStep?: (index: number, total: number, action: Action) => void;
  onRateLimit?: (secondsRemaining: number, context: string) => void;
}

export interface DareHopUploaderConfig {
  password: string;
  startStudio: number;
  endStudio: number;
  uploadCover: boolean;
  fullMetadata: boolean;
  skipAlreadySubmitted: boolean;
  includeDropped: boolean;
  dryRun: boolean;
}

export interface DareHopAuditorConfig {
  password: string;
  startStudio: number;
  endStudio: number;
  includeDropped: boolean;
}

export type UploaderOutcome = 'uploaded' | 'skipped' | 'failed' | 'dry_run';

export interface UploaderGameResult {
  studioIndex: number;
  studioName: string;
  email: string;
  gameTitle: string;
  folderName?: string;
  outcome: UploaderOutcome;
  gameId?: string;
  versionId?: string;
  versionStatus?: string;
  previewUrl?: string;
  elapsedMs: number;
  note: string;
}

export type CheckOutcome = 'clean' | 'warnings' | 'failed' | 'no_checks' | 'no_version' | 'unknown';

export interface AuditGameRow {
  studioIndex: number;
  studioName: string;
  email: string;
  expectedTitle: string;
  dropped: boolean;
  uploaded: boolean;
  gameId?: string;
  gameSlug?: string;
  gameStatus?: string;
  latestVersionId?: string;
  latestVersion?: string;
  latestVersionStatus?: string;
  hasCover: boolean;
  checkResult: CheckOutcome;
  checkPass: number;
  checkWarn: number;
  checkFail: number;
  checkDetails?: string;
  previewUrl?: string;
  error?: string;
}

export interface AuditStudioResult {
  studioIndex: number;
  studioName: string;
  email: string;
  authOk: boolean;
  error?: string;
  gameCount: number;
}

export interface AuditSummary {
  studiosTotal: number;
  studiosChecked: number;
  studiosFailed: number;
  expectedActive: number;
  uploadedActive: number;
  inReview: number;
  draftOrNoBuild: number;
  missingCovers: number;
  checksClean: number;
  checksWarnings: number;
  checksFailed: number;
}
