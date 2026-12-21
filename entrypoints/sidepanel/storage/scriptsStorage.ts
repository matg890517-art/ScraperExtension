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
  const defaults = defaultScripts().map((d) => stored.find((s) => s.id === d.id) ?? d);
  const customs = stored.filter((s) => !defaultScriptFor(s.id));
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
