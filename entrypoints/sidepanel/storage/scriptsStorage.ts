import { browser } from 'wxt/browser';
import type { SavedScript, Script } from '../automation/types';

const STORAGE_KEY = 'scraper_ext_custom_scripts_v1';
const SESSION_PW_KEY = 'scraper_ext_session_pw_v1';

export const SAMPLE_SCRIPTS: SavedScript[] = [
  {
    id: 'sample-login-flow',
    name: 'Login Form Walkthrough',
    description: 'Classic click, waitFor, and React-safe type example.',
    updatedAt: 0,
    script: [
      { type: 'waitFor', text: 'Login', timeout: 5000 },
      { type: 'click', text: 'Login' },
      { type: 'waitFor', text: 'Username', timeout: 3000 },
      { type: 'type', text: 'Username', value: 'demo@example.com' },
      { type: 'log', message: 'Filled username field', level: 'success' },
    ],
  },
  {
    id: 'sample-scrape-and-api',
    name: 'Extract & API Check',
    description: 'Extract page title via selector and call a JSON API with variable interpolation.',
    updatedAt: 0,
    script: [
      { type: 'extract', selector: 'h1', saveAs: 'heading' },
      { type: 'log', message: 'Page H1: {{heading}}', level: 'info' },
      {
        type: 'httpRequest',
        method: 'GET',
        url: 'https://dev.darehop.com/api/dev/me',
        credentials: 'include',
        retryOn429: true,
        saveAs: 'me',
      },
      {
        type: 'if',
        condition: { var: 'meStatus', op: 'eq', value: '200' },
        then: [{ type: 'log', message: 'Authenticated session active!', level: 'success' }],
        else: [{ type: 'log', message: 'Not signed in (HTTP {{meStatus}}).', level: 'warn' }],
      },
    ],
  },
];

export async function loadSavedScripts(): Promise<SavedScript[]> {
  try {
    if (Boolean(browser.storage?.local)) {
      const data = await browser.storage.local.get(STORAGE_KEY);
      const list = data[STORAGE_KEY];
      if (Array.isArray(list) && list.length > 0) {
        return list as SavedScript[];
      }
    }
  } catch {
    // Fallback to sample scripts
  }
  return SAMPLE_SCRIPTS.map((s) => ({ ...s, updatedAt: Date.now() }));
}

export async function saveCustomScripts(scripts: SavedScript[]): Promise<void> {
  try {
    if (Boolean(browser.storage?.local)) {
      await browser.storage.local.set({ [STORAGE_KEY]: scripts });
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function createScriptRecord(name: string, script: Script): SavedScript {
  return {
    id: `script-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    script,
    updatedAt: Date.now(),
  };
}

export async function loadSessionPassword(): Promise<string> {
  try {
    if (Boolean(browser.storage?.session)) {
      const res = await browser.storage.session.get(SESSION_PW_KEY);
      return typeof res[SESSION_PW_KEY] === 'string' ? res[SESSION_PW_KEY] : '';
    }
    return sessionStorage.getItem(SESSION_PW_KEY) ?? '';
  } catch {
    return '';
  }
}

export async function saveSessionPassword(pw: string): Promise<void> {
  try {
    if (Boolean(browser.storage?.session)) {
      if (pw) await browser.storage.session.set({ [SESSION_PW_KEY]: pw });
      else await browser.storage.session.remove(SESSION_PW_KEY);
      return;
    }
    if (pw) sessionStorage.setItem(SESSION_PW_KEY, pw);
    else sessionStorage.removeItem(SESSION_PW_KEY);
  } catch {
    // Ignore
  }
}
