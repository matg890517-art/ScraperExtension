// What the Steps list needs to add and edit a step without touching the JSON:
// a starting point for each action, a one-line description, and its form fields.

import type { Action, Condition } from './types';

export type ActionType = Action['type'];

/** Position of a step in a script, e.g. [1, 'steps', 0, 'else', 2]. */
export type StepPath = Array<string | number>;

export function pathKey(path: StepPath): string {
  return path.join('.');
}

export const STEP_SNIPPETS: Record<ActionType, Action> = {
  navigate: { type: 'navigate', url: '/' },
  click: { type: 'click', text: 'Save' },
  clickSelector: { type: 'clickSelector', selector: 'button.primary' },
  type: { type: 'type', text: 'Title', value: 'Hello' },
  typeSelector: { type: 'typeSelector', selector: 'input[name="title"]', value: 'Hello' },
  select: { type: 'select', target: 'Category', value: 'Other' },
  uploadFile: { type: 'uploadFile', file: '*.pdf' },
  wait: { type: 'wait', ms: 1000 },
  waitFor: { type: 'waitFor', text: 'Saved', timeout: 10000 },
  waitForSelector: { type: 'waitForSelector', selector: 'table', timeout: 10000 },
  scroll: { type: 'scroll', to: 'bottom', times: 3 },
  pressKey: { type: 'pressKey', key: 'Enter' },
  extract: { type: 'extract', selector: 'h1', saveAs: 'heading' },
  extractAll: { type: 'extractAll', selector: 'table tbody tr', saveAs: 'rows' },
  setVar: { type: 'setVar', name: 'myVar', value: 'hello' },
  forEach: { type: 'forEach', source: '$localFiles', itemVar: 'item', steps: [{ type: 'log', message: '{{item.name}}' }] },
  loop: { type: 'loop', items: ['a', 'b'], itemVar: 'item', steps: [{ type: 'log', message: '{{item}}' }] },
  if: { type: 'if', condition: { var: 'rowsCount', op: 'gt', value: 0 }, then: [{ type: 'log', message: 'Found {{rowsCount}} rows' }] },
  group: { type: 'group', name: 'New block', steps: [] },
  ask: { type: 'ask', question: 'Check the page. Go on?', options: ['Continue', 'Skip'], saveAs: 'answer' },
  log: { type: 'log', message: 'Step done', level: 'info' },
};

/** The actions offered when adding a step, in the order they are listed. "loop" is the same as forEach. */
export const ADDABLE_STEPS: ActionType[] = [
  'click',
  'type',
  'select',
  'navigate',
  'waitFor',
  'wait',
  'uploadFile',
  'extract',
  'extractAll',
  'if',
  'forEach',
  'group',
  'ask',
  'setVar',
  'log',
  'scroll',
  'pressKey',
  'clickSelector',
  'typeSelector',
  'waitForSelector',
];

export const STEP_HELP: Record<ActionType, string> = {
  click: 'Click a button or link found by its text.',
  clickSelector: 'Click the element matching a CSS selector.',
  type: 'Type into a field found by its label.',
  typeSelector: 'Type into the field matching a CSS selector.',
  select: 'Pick an option in a dropdown or chip group.',
  uploadFile: 'Attach a file from the picked local folder.',
  navigate: 'Open an address in the tab.',
  wait: 'Pause for a fixed time.',
  waitFor: 'Wait until the page shows some text.',
  waitForSelector: 'Wait until an element appears.',
  scroll: 'Scroll the page or an element.',
  pressKey: 'Press a key such as Enter or Escape.',
  extract: "Save one element's text into a variable.",
  extractAll: 'Collect a row for every matching element.',
  setVar: 'Set a variable.',
  forEach: 'Repeat steps for each item of a list.',
  loop: 'Repeat steps for each item of a list.',
  if: 'Run steps only when a condition is true.',
  group: 'A plain block: keep steps together under a name.',
  ask: 'Stop and ask you to decide or to type something.',
  log: 'Write a line to the log.',
};

export const OP_WORDS: Record<Condition['op'], string> = {
  exists: 'exists',
  notExists: 'does not exist',
  eq: '=',
  neq: '≠',
  contains: 'contains',
  notContains: 'does not contain',
  gt: '>',
  lt: '<',
  truthy: 'is true',
  falsy: 'is false',
};

export type FieldDef = {
  /** Property of the step. A dot reaches one level in: "condition.var". */
  key: string;
  label: string;
  /**
   * text / long: one line or several. number. switch: on or off. choice: one of `options`.
   * json: a list or object written as JSON. value: plain text, or JSON when it is a list or object.
   */
  kind: 'text' | 'long' | 'number' | 'switch' | 'choice' | 'json' | 'value';
  /** The step is not valid without it: it is always kept, and flagged when left empty. */
  required?: boolean;
  /** Always kept, but an empty value is fine. */
  keep?: boolean;
  /** For a choice. The option with value "" leaves the property out. */
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  /** For a switch: its state when the property is left out. */
  on?: boolean;
  /** Takes half of the row. */
  half?: boolean;
};

const timeout = (ms: number): FieldDef => ({ key: 'timeout', label: 'Give up after (ms)', kind: 'number', placeholder: String(ms), half: true });
const selector = (label = 'CSS selector'): FieldDef => ({ key: 'selector', label, kind: 'text', required: true, placeholder: 'button.primary' });
const whichMatch: FieldDef = { key: 'index', label: 'Which match (0 = first)', kind: 'number', placeholder: '0', half: true };
const clearFirst: FieldDef = { key: 'clear', label: 'Clear the field first', kind: 'switch', on: true };
const untilGone: FieldDef = { key: 'hidden', label: 'Wait until it is gone instead', kind: 'switch' };

const loopFields: FieldDef[] = [
  {
    key: 'source',
    label: 'Go through',
    kind: 'choice',
    options: [
      { value: '', label: 'A list (set below)' },
      { value: '$localFiles', label: 'Each file in the picked folder' },
      { value: '$localFolders', label: 'Each folder in the picked folder' },
    ],
  },
  { key: 'itemsVar', label: 'List variable', kind: 'text', placeholder: 'rows' },
  { key: 'items', label: 'Or a list written here (JSON)', kind: 'json', placeholder: '["a", "b"]' },
  { key: 'itemVar', label: 'Name for each item', kind: 'text', placeholder: 'item', half: true },
  { key: 'indexVar', label: 'Name for its position', kind: 'text', placeholder: 'index', half: true },
  { key: 'continueOnError', label: 'Carry on with the next item when one fails', kind: 'switch' },
];

export const STEP_FIELDS: Record<ActionType, FieldDef[]> = {
  click: [
    { key: 'text', label: 'Text to click', kind: 'text', required: true },
    {
      key: 'match',
      label: 'Match',
      kind: 'choice',
      half: true,
      options: [
        { value: '', label: 'Auto' },
        { value: 'exact', label: 'Exact' },
        { value: 'contains', label: 'Contains' },
      ],
    },
    whichMatch,
    timeout(8000),
  ],
  clickSelector: [selector(), whichMatch, timeout(8000)],
  type: [
    { key: 'text', label: 'Field label', kind: 'text', required: true },
    { key: 'value', label: 'Text to type', kind: 'long', keep: true },
    clearFirst,
    timeout(8000),
  ],
  typeSelector: [selector('Field selector'), { key: 'value', label: 'Text to type', kind: 'long', keep: true }, clearFirst, timeout(8000)],
  select: [
    { key: 'target', label: 'Dropdown label', kind: 'text' },
    { key: 'selector', label: 'Or its CSS selector', kind: 'text' },
    { key: 'value', label: 'Option to pick', kind: 'text', keep: true },
    timeout(8000),
  ],
  uploadFile: [
    { key: 'fileVar', label: 'File variable', kind: 'text', placeholder: 'item.file' },
    { key: 'file', label: 'Or a file name', kind: 'text', placeholder: '*.pdf' },
    { key: 'folder', label: 'Folder to look in', kind: 'text', placeholder: "the loop item's folder" },
    { key: 'selector', label: 'File input selector', kind: 'text', placeholder: 'chosen automatically' },
    { key: 'accept', label: 'Input type hint', kind: 'text', placeholder: 'pdf, zip, image', half: true },
    timeout(8000),
  ],
  navigate: [{ key: 'url', label: 'Address', kind: 'text', required: true, placeholder: '/page or https://…' }, timeout(30000)],
  wait: [{ key: 'ms', label: 'Milliseconds', kind: 'number', required: true, half: true }],
  waitFor: [{ key: 'text', label: 'Text to wait for', kind: 'text', required: true }, untilGone, timeout(10000)],
  waitForSelector: [selector(), untilGone, timeout(10000)],
  scroll: [
    {
      key: 'to',
      label: 'Scroll to',
      kind: 'choice',
      half: true,
      options: [
        { value: '', label: 'An amount or element' },
        { value: 'top', label: 'Top' },
        { value: 'bottom', label: 'Bottom' },
      ],
    },
    { key: 'y', label: 'Pixels', kind: 'number', placeholder: 'one screen', half: true },
    { key: 'selector', label: 'Element selector', kind: 'text', placeholder: 'the whole page' },
    { key: 'times', label: 'Repeat', kind: 'number', placeholder: '1', half: true },
    { key: 'delayMs', label: 'Pause between (ms)', kind: 'number', half: true },
  ],
  pressKey: [
    { key: 'key', label: 'Key', kind: 'text', required: true, placeholder: 'Enter' },
    { key: 'text', label: 'Field label', kind: 'text', placeholder: 'the focused element' },
    { key: 'selector', label: 'Or its CSS selector', kind: 'text' },
  ],
  extract: [
    { key: 'selector', label: 'CSS selector', kind: 'text' },
    { key: 'text', label: 'Or text to find', kind: 'text' },
    { key: 'attribute', label: 'Attribute', kind: 'text', placeholder: 'the text', half: true },
    { key: 'saveAs', label: 'Save as variable', kind: 'text', required: true, half: true },
    { key: 'label', label: 'Name in Extracted Data', kind: 'text', placeholder: 'same as the variable' },
  ],
  extractAll: [
    selector('Selector of each row'),
    { key: 'saveAs', label: 'Save as', kind: 'text', placeholder: 'rows', half: true },
    { key: 'limit', label: 'At most', kind: 'number', placeholder: 'all', half: true },
    { key: 'append', label: 'Keep the rows saved earlier', kind: 'switch' },
    { key: 'fields', label: 'Columns (JSON, optional)', kind: 'json', placeholder: '{ "title": "h2", "link": { "selector": "a", "attribute": "href" } }' },
  ],
  setVar: [
    { key: 'name', label: 'Variable name', kind: 'text', required: true },
    { key: 'value', label: 'Value', kind: 'value' },
  ],
  forEach: loopFields,
  loop: loopFields,
  if: [
    { key: 'condition.var', label: 'Variable', kind: 'text', required: true, placeholder: 'rowsCount' },
    {
      key: 'condition.op',
      label: 'Test',
      kind: 'choice',
      half: true,
      required: true,
      options: (Object.keys(OP_WORDS) as Array<Condition['op']>).map((op) => ({ value: op, label: OP_WORDS[op] })),
    },
    { key: 'condition.value', label: 'Value', kind: 'text', half: true, placeholder: 'not needed' },
  ],
  group: [{ key: 'name', label: 'Name of the block', kind: 'text', placeholder: 'Block' }],
  ask: [
    { key: 'question', label: 'Question', kind: 'long', required: true },
    { key: 'options', label: 'Buttons (JSON list)', kind: 'json', placeholder: '["Continue", "Skip"]' },
    { key: 'saveAs', label: 'Save the chosen button as', kind: 'text', placeholder: 'answer' },
    { key: 'input', label: 'Label of a text box', kind: 'text', placeholder: 'no text box', half: true },
    { key: 'inputSaveAs', label: 'Save the text as', kind: 'text', half: true },
    { key: 'requireInputFor', label: 'Buttons that need text first (JSON list)', kind: 'json', placeholder: '["Request changes"]' },
  ],
  log: [
    { key: 'message', label: 'Message', kind: 'long', required: true },
    {
      key: 'level',
      label: 'Level',
      kind: 'choice',
      half: true,
      options: [
        { value: '', label: 'Info' },
        { value: 'success', label: 'Success' },
        { value: 'warn', label: 'Warning' },
        { value: 'error', label: 'Error' },
      ],
    },
  ],
};

/** Fields every step has. */
export const COMMON_FIELDS: FieldDef[] = [
  { key: 'note', label: 'Note', kind: 'long', placeholder: 'a reminder shown in the Steps list' },
  { key: 'optional', label: 'Optional: carry on if this step fails', kind: 'switch' },
];

export function readField(action: Action, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>((cur, part) => (cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined), action);
}

/** A copy of the step with one property set, or removed when the value is undefined. */
export function writeField(action: Action, key: string, value: unknown): Action {
  const next = { ...action } as Record<string, unknown>;
  const [head = '', inner] = key.split('.');
  if (inner === undefined) {
    if (value === undefined) delete next[head];
    else next[head] = value;
  } else {
    const child = { ...((next[head] as Record<string, unknown> | undefined) ?? {}) };
    if (value === undefined) delete child[inner];
    else child[inner] = value;
    next[head] = child;
  }
  return next as unknown as Action;
}

/** Whether the list at `listPath` lies inside the step at `path` (so that step cannot be moved into it). */
export function listIsInside(listPath: StepPath, path: StepPath): boolean {
  return listPath.length > path.length && path.every((part, i) => listPath[i] === part);
}

/** A list of steps inside a block: the property that holds it, and what the Steps list calls it. */
export type LaneKey = 'then' | 'else' | 'steps';

/**
 * The lists of steps a block holds, in the order they are drawn. An "if" always offers an else
 * lane here, also while it has none. A step that is not a block has no lanes.
 */
export function lanesOf(action: Action): Array<{ key: LaneKey; label: string; steps: Action[] }> {
  if (action.type === 'if') {
    return [
      { key: 'then', label: 'THEN', steps: action.then },
      { key: 'else', label: 'ELSE', steps: action.else ?? [] },
    ];
  }
  if (action.type === 'forEach' || action.type === 'loop') return [{ key: 'steps', label: 'DO', steps: action.steps }];
  if (action.type === 'group') return [{ key: 'steps', label: '', steps: action.steps }];
  return [];
}

/** The word the Steps list shows for a block. */
export function blockWord(action: Action): string {
  if (action.type === 'if') return 'IF';
  if (action.type === 'forEach' || action.type === 'loop') return 'REPEAT';
  if (action.type === 'group') return 'BLOCK';
  return '';
}

/** How many steps sit inside this one, at any depth. */
export function nestedStepCount(action: Action): number {
  return lanesOf(action).reduce((n, lane) => n + lane.steps.reduce((m, s) => m + 1 + nestedStepCount(s), 0), 0);
}

/** Whether `target` is this step or sits somewhere inside it. */
export function holdsStep(action: Action, target: Action): boolean {
  return action === target || lanesOf(action).some((lane) => lane.steps.some((s) => holdsStep(s, target)));
}
