// FlowPilot JSON DOM automation language.
// Every action runs in the active Chrome tab through DOM operations only.

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  message: string;
}

export type MatchMode = 'auto' | 'exact' | 'contains';

export interface Condition {
  /** Variable path, e.g. "item.zipFile" or "status". */
  var: string;
  op:
    | 'exists'
    | 'notExists'
    | 'eq'
    | 'neq'
    | 'contains'
    | 'notContains'
    | 'gt'
    | 'lt'
    | 'truthy'
    | 'falsy';
  value?: string | number | boolean;
}

/** Optional note shown in the Steps list (JSON has no comments). */
interface Noted {
  note?: string;
  /** When true, a failure of this step is logged as a warning and the run continues. */
  optional?: boolean;
}

export type ExtractField =
  | string
  | {
      selector?: string;
      attribute?: string;
      /** Table column header to read (case-insensitive). */
      column?: string;
    };

export type Action = Noted &
  (
    // Original actions (kept for backward compatibility)
    | { type: 'click'; text: string; match?: MatchMode; index?: number; timeout?: number }
    | { type: 'type'; text: string; value: string; clear?: boolean; timeout?: number }
    | { type: 'wait'; ms: number }
    | { type: 'waitFor'; text: string; timeout?: number; hidden?: boolean }
    // Selector actions
    | { type: 'clickSelector'; selector: string; index?: number; timeout?: number }
    | { type: 'typeSelector'; selector: string; value: string; clear?: boolean; timeout?: number }
    | { type: 'waitForSelector'; selector: string; timeout?: number; hidden?: boolean }
    | {
        type: 'select';
        target?: string;
        selector?: string;
        value: string;
        by?: 'label' | 'selector';
        timeout?: number;
      }
    | {
        type: 'uploadFile';
        /** Variable holding a File from the picked local folder, e.g. "item.file". */
        fileVar?: string;
        /** Or a file name, e.g. "report.pdf". "*" and "?" are wildcards: "*.pdf". */
        file?: string;
        /** Folder to look in when using "file" (default: the loop item's folder, else every folder). */
        folder?: string;
        selector?: string;
        /** Picks between several file inputs by their accept list, e.g. "pdf", "zip" or "image". */
        accept?: string;
        timeout?: number;
      }
    | {
        type: 'navigate';
        url: string;
        waitUntil?: 'load' | 'domcontentloaded' | 'complete';
        timeout?: number;
      }
    | {
        type: 'scroll';
        to?: 'top' | 'bottom';
        selector?: string;
        y?: number;
        /** Repeat scrolling (for lazy lists). Default 1. */
        times?: number;
        delayMs?: number;
      }
    | { type: 'pressKey'; key: string; selector?: string; text?: string }
    | {
        type: 'extract';
        selector?: string;
        text?: string;
        attribute?: string;
        saveAs: string;
        label?: string;
      }
    | {
        type: 'extractAll';
        selector: string;
        fields?: Record<string, ExtractField>;
        /** Include table columns by header automatically (default true when fields omitted). */
        columns?: boolean;
        saveAs?: string;
        append?: boolean;
        limit?: number;
      }
    | { type: 'setVar'; name: string; value: unknown }
    | {
        type: 'forEach' | 'loop';
        /** "$localFolders" loops over the folders in the picked local folder, "$localFiles" over its files. */
        source?: string;
        itemsVar?: string;
        /** Inline array of items. */
        items?: unknown[];
        itemVar?: string;
        indexVar?: string;
        steps: Action[];
        continueOnError?: boolean;
      }
    | { type: 'if'; condition: Condition; then: Action[]; else?: Action[] }
    /** A plain block: a named group of steps that run one after another. */
    | { type: 'group'; name?: string; steps: Action[] }
    | {
        /** Stops and asks the person at the side panel. The run goes on when they answer. */
        type: 'ask';
        question: string;
        /** The buttons to answer with. Without any, there is one "Continue" button. */
        options?: string[];
        /** Variable that gets the text of the chosen button. */
        saveAs?: string;
        /** Label of a text box shown with the question. Leave it out for no text box. */
        input?: string;
        /** Variable that gets what was typed. */
        inputSaveAs?: string;
        /** Buttons that only work once something is typed. */
        requireInputFor?: string[];
      }
    | { type: 'log'; message: string; level?: LogLevel }
  );

export type Script = Action[];

export type ScriptKind = 'default-uploader' | 'default-updater' | 'default-reviewer' | 'default-review' | 'custom';

export interface SavedScript {
  id: string;
  name: string;
  description?: string;
  kind: ScriptKind;
  script: Script;
  updatedAt: number;
  /** For a built-in preset: the revision of the built-in steps this copy started from. */
  revision?: number;
  /** For a built-in preset: whether its steps were changed since it was last reset. */
  edited?: boolean;
}

export interface PauseController {
  isPaused: () => boolean;
  waitIfPaused: (signal?: AbortSignal) => Promise<void>;
}

export type DataRow = Record<string, string | number | boolean | null>;

/** A question an "ask" step puts to the person. */
export interface AskRequest {
  question: string;
  options: string[];
  /** Label of the text box, when there is one. */
  input?: string;
  requireInputFor: string[];
}

export interface AskAnswer {
  choice: string;
  text: string;
}

export interface RunOptions {
  signal?: AbortSignal;
  pause?: PauseController;
  vars?: Record<string, unknown>;
  onLog?: (level: LogLevel, message: string) => void;
  onStep?: (action: Action, depth: number) => void;
  onProgress?: (done: number, total: number) => void;
  /** Called with the whole Extracted Data table every time it changes. */
  onData?: (rows: DataRow[]) => void;
  /** Resolve a File for uploadFile from the picked local folder. */
  resolveFile?: (fileVar: string | undefined, fileName: string | undefined, folder: string | undefined, vars: Record<string, unknown>) => Promise<File | null>;
  /** Return items for forEach source "$localFolders". */
  getLocalFolders?: () => Promise<unknown[]>;
  /** Return items for forEach source "$localFiles". */
  getLocalFiles?: () => Promise<unknown[]>;
  /** Put a question to the person and wait for the answer (the "ask" step). */
  ask?: (request: AskRequest) => Promise<AskAnswer>;
}
