import { browser } from 'wxt/browser';
import type { SavedScript, Script } from '../automation/types';
import { defaultScriptFor, defaultScripts } from '../presets/defaultScripts';

const STORAGE_KEY = 'flowpilot_scripts_v2';

export const SAMPLE_SCRIPTS: SavedScript[] = [
  {
    id: 'sample-extract-table',
    name: 'Sample: Extract a Table',
    description: 'Scroll the page, then collect every table row into Extracted Data.',
    kind: 'custom',
    updatedAt: 0,
    script: [
      { type: 'scroll', to: 'bottom', times: 2 },
      { type: 'extractAll', selector: 'table tbody tr', saveAs: 'rows' },
      { type: 'log', message: 'Collected {{rowsCount}} rows', level: 'success' },
    ],
  },
  {
    id: 'sample-form-fill',
    name: 'Sample: Fill a Form',
    description: 'Click, wait, type (React-safe), choose from a dropdown, press Enter.',
    kind: 'custom',
    updatedAt: 0,
    script: [
      { type: 'waitFor', text: 'Login', timeout: 5000 },
      { type: 'click', text: 'Login' },
      { type: 'type', text: 'Email', value: 'demo@example.com' },
      { type: 'select', target: 'Country', value: 'Canada', optional: true },
      { type: 'pressKey', key: 'Enter', text: 'Email' },
      { type: 'log', message: 'Form submitted', level: 'success' },
    ],
  },
];

function normalize(list: unknown): SavedScript[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s): s is SavedScript => Boolean(s) && typeof s === 'object' && Array.isArray((s as SavedScript).script))
    .map((s) => ({ ...s, kind: s.kind ?? 'custom' }));
}

export async function loadScripts(): Promise<SavedScript[]> {
  let stored: SavedScript[] = [];
  try {
    const data = await browser.storage.local.get(STORAGE_KEY);
    stored = normalize(data[STORAGE_KEY]);
  } catch {
    stored = [];
  }
  // A preset keeps the steps the user edited, but its number, name and description are the current ones.
  const defaults = defaultScripts().map((d) => {
    const mine = stored.find((s) => s.id === d.id);
    if (!mine) return d;
    // An untouched copy of older built-in steps is simply replaced by the current ones. A copy that
    // was edited (or that is too old to say) is kept; the side panel then offers the update.
    if (mine.revision !== d.revision && mine.edited === false) return d;
    return { ...mine, name: d.name, description: d.description, kind: d.kind };
  });
  // A stored preset that is no longer built in was written for an older DareHop console. It is
  // kept as an ordinary script, marked as old, so that nothing the user edited is lost.
  const customs = stored
    .filter((s) => !defaultScriptFor(s.id))
    .map((s) =>
      s.kind === 'custom'
        ? s
        : { ...s, kind: 'custom' as const, name: s.name.replace(/^#\d+\s+/, '').replace(/ \(old console\)$/, '') + ' (old console)' },
    );
  const base = customs.length || stored.length ? customs : SAMPLE_SCRIPTS.map((s) => ({ ...s }));
  return [...defaults, ...base];
}

export async function saveScripts(scripts: SavedScript[]): Promise<void> {
  try {
    await browser.storage.local.set({ [STORAGE_KEY]: scripts });
  } catch {
    // Ignore storage quota errors
  }
}

export function createScriptRecord(name: string, script: Script): SavedScript {
  return {
    id: 'script-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    name,
    kind: 'custom',
    script,
    updatedAt: Date.now(),
  };
}
