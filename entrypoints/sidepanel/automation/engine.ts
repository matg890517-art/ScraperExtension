import { browser } from 'wxt/browser';
import type {
  Action,
  Condition,
  LogLevel,
  PauseController,
  RunOptions,
  Script,
} from './types';

export class AutomationAbortedError extends Error {
  constructor(message = 'Automation stopped by user.') {
    super(message);
    this.name = 'AutomationAbortedError';
  }
}

export function createPauseController(): PauseController & {
  pause: () => void;
  resume: () => void;
} {
  let paused = false;
  let waiters: Array<() => void> = [];

  return {
    isPaused: () => paused,
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
      const list = waiters;
      waiters = [];
      for (const fn of list) fn();
    },
    waitIfPaused: (signal?: AbortSignal) => {
      if (signal?.aborted) return Promise.reject(new AutomationAbortedError());
      if (!paused) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          waiters = waiters.filter((w) => w !== onResume);
          reject(new AutomationAbortedError());
        };
        const onResume = () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        waiters.push(onResume);
      });
    },
  };
}

export function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AutomationAbortedError();
  }
}

export async function abortableSleep(
  ms: number,
  signal?: AbortSignal,
  pause?: PauseController,
): Promise<void> {
  checkAborted(signal);
  if (ms <= 0) return;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);
    const remaining = end - Date.now();
    const chunk = Math.min(remaining, 250);
    if (chunk <= 0) break;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, chunk);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new AutomationAbortedError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}

function getPathValue(vars: Record<string, unknown>, path: string): unknown {
  const parts = path.trim().split('.');
  let cur: unknown = vars;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function interpolateString(
  template: string,
  vars: Record<string, unknown>,
): string {
  return template.replace(/{{s*([^}]+?)s*}}/g, (_, expr: string) => {
    const val = getPathValue(vars, expr);
    if (val === undefined || val === null) return '';
    return typeof val === 'object' ? JSON.stringify(val) : String(val);
  });
}

function interpolateUnknown(
  value: unknown,
  vars: Record<string, unknown>,
): unknown {
  if (typeof value === 'string') return interpolateString(value, vars);
  if (Array.isArray(value)) return value.map((v) => interpolateUnknown(v, vars));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = interpolateUnknown(v, vars);
    }
    return out;
  }
  return value;
}

function evaluateCondition(
  condition: Condition,
  vars: Record<string, unknown>,
): boolean {
  const actual = getPathValue(vars, condition.var);
  const expected =
    condition.value !== undefined
      ? interpolateString(condition.value, vars)
      : undefined;

  switch (condition.op) {
    case 'exists':
      return actual !== undefined && actual !== null && actual !== '';
    case 'notExists':
      return actual === undefined || actual === null || actual === '';
    case 'eq':
      return String(actual ?? '') === String(expected ?? '');
    case 'neq':
      return String(actual ?? '') !== String(expected ?? '');
    case 'contains':
      return String(actual ?? '').includes(String(expected ?? ''));
    default:
      return false;
  }
}

async function executeInPage<T>(
  tabId: number,
  func: (...args: any[]) => T,
  args: any[] = [],
): Promise<T | undefined> {
  const results = await browser.scripting.executeScript({
    target: { tabId },
    func,
    args,
  });
  return results[0]?.result as T | undefined;
}

async function click(tabId: number, text: string): Promise<void> {
  const success = await executeInPage(
    tabId,
    (targetRaw: string) => {
      const normalize = (v: string) => v.replace(/s+/g, ' ').trim();
      const target = normalize(targetRaw);
      const elements = document.querySelectorAll<HTMLElement>(
        'button, a, [role="button"], [role="link"], input[type="submit"], input[type="button"]',
      );
      for (const el of elements) {
        const label = normalize(
          el.textContent ||
            el.getAttribute('aria-label') ||
            (el instanceof HTMLInputElement ? el.value : '') ||
            '',
        );
        if (label === target) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          el.click();
          return true;
        }
      }
      return false;
    },
    [text],
  );
  if (!success) throw new Error(`Could not find element: "${text}"`);
}

async function clickSelector(tabId: number, selector: string): Promise<void> {
  const success = await executeInPage(
    tabId,
    (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.click();
      return true;
    },
    [selector],
  );
  if (!success) throw new Error(`Could not find selector: "${selector}"`);
}

async function reactSafeTypeInTab(
  tabId: number,
  target: string,
  value: string,
  bySelector: boolean,
): Promise<void> {
  const success = await executeInPage(
    tabId,
    (targetRaw: string, nextValue: string, isSelector: boolean) => {
      const normalize = (s: string) => s.replace(/s+/g, ' ').trim().toLowerCase();

      function setNativeValue(
        el: HTMLInputElement | HTMLTextAreaElement,
        val: string,
      ) {
        const proto =
          el instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        el.focus();
        if (setter) {
          setter.call(el, val);
        } else {
          el.value = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }

      if (isSelector) {
        const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          targetRaw,
        );
        if (!el) return false;
        setNativeValue(el, nextValue);
        return true;
      }

      const wanted = normalize(targetRaw);

      // 1. Match via <label for="..."> or nested inside <label>
      const labels = document.querySelectorAll<HTMLLabelElement>('label');
      for (const lbl of labels) {
        if (normalize(lbl.textContent ?? '') === wanted) {
          const forId = lbl.getAttribute('for');
          const linked = forId
            ? document.getElementById(forId)
            : lbl.querySelector('input, textarea');
          if (
            linked instanceof HTMLInputElement ||
            linked instanceof HTMLTextAreaElement
          ) {
            setNativeValue(linked, nextValue);
            return true;
          }
        }
      }

      // 2. Match via aria-label, placeholder, name, or id
      const inputs = document.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
      >('input, textarea');
      for (const el of inputs) {
        const candidates = [
          el.getAttribute('aria-label'),
          el.placeholder,
          el.name,
          el.id,
        ].filter(Boolean) as string[];
        if (candidates.some((c) => normalize(c) === wanted)) {
          setNativeValue(el, nextValue);
          return true;
        }
      }

      // 3. Fallback: try as CSS selector
      try {
        const byCss = document.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >(targetRaw);
        if (
          byCss instanceof HTMLInputElement ||
          byCss instanceof HTMLTextAreaElement
        ) {
          setNativeValue(byCss, nextValue);
          return true;
        }
      } catch {
        // Not a valid CSS selector
      }

      return false;
    },
    [target, value, bySelector],
  );
  if (!success) {
    throw new Error(
      `Could not find input ${bySelector ? 'selector' : 'field'}: "${target}"`,
    );
  }
}

async function selectOption(
  tabId: number,
  target: string,
  value: string,
  by: 'label' | 'selector' = 'label',
): Promise<void> {
  const success = await executeInPage(
    tabId,
    (targetRaw: string, wantedValue: string, mode: string) => {
      const normalize = (s: string) => s.replace(/s+/g, ' ').trim().toLowerCase();
      let selectEl: HTMLSelectElement | null = null;

      if (mode === 'selector') {
        selectEl = document.querySelector<HTMLSelectElement>(targetRaw);
      } else {
        const wanted = normalize(targetRaw);
        const labels = document.querySelectorAll<HTMLLabelElement>('label');
        for (const lbl of labels) {
          if (normalize(lbl.textContent ?? '') === wanted) {
            const forId = lbl.getAttribute('for');
            const candidate = forId
              ? document.getElementById(forId)
              : lbl.querySelector('select');
            if (candidate instanceof HTMLSelectElement) {
              selectEl = candidate;
              break;
            }
          }
        }
        if (!selectEl) {
          const selects = document.querySelectorAll<HTMLSelectElement>('select');
          for (const el of selects) {
            const cands = [
              el.getAttribute('aria-label'),
              el.name,
              el.id,
            ].filter(Boolean) as string[];
            if (cands.some((c) => normalize(c) === wanted)) {
              selectEl = el;
              break;
            }
          }
        }
      }

      if (!selectEl) return false;
      const wantedOpt = normalize(wantedValue);
      const match = Array.from(selectEl.options).find(
        (opt) =>
          normalize(opt.value) === wantedOpt ||
          normalize(opt.textContent ?? '') === wantedOpt,
      );
      if (!match) return false;

      const setter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        'value',
      )?.set;
      if (setter) setter.call(selectEl, match.value);
      else selectEl.value = match.value;
      selectEl.dispatchEvent(new Event('input', { bubbles: true }));
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    [target, value, by],
  );
  if (!success) {
    throw new Error(`Could not select "${value}" in "${target}"`);
  }
}

async function waitForText(
  tabId: number,
  text: string,
  timeout = 10000,
  signal?: AbortSignal,
  pause?: PauseController,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);
    const exists = await executeInPage(
      tabId,
      (t: string) => document.body.innerText.includes(t),
      [text],
    );
    if (exists) return;
    await abortableSleep(200, signal, pause);
  }
  throw new Error(`Timeout waiting for text: "${text}"`);
}

async function waitForSelector(
  tabId: number,
  selector: string,
  timeout = 10000,
  signal?: AbortSignal,
  pause?: PauseController,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);
    const exists = await executeInPage(
      tabId,
      (sel: string) => Boolean(document.querySelector(sel)),
      [selector],
    );
    if (exists) return;
    await abortableSleep(200, signal, pause);
  }
  throw new Error(`Timeout waiting for selector: "${selector}"`);
}

async function navigateTab(
  tabId: number,
  url: string,
  waitUntil: 'load' | 'domcontentloaded' | 'complete' = 'complete',
  timeout = 30000,
  signal?: AbortSignal,
  pause?: PauseController,
): Promise<void> {
  checkAborted(signal);
  await browser.tabs.update(tabId, { url });
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);
    const tab = await browser.tabs.get(tabId);
    if (waitUntil === 'domcontentloaded' && tab.status !== 'unloaded') {
      const ready = await executeInPage(tabId, () => document.readyState).catch(
        () => undefined,
      );
      if (ready === 'interactive' || ready === 'complete') return;
    } else if (tab.status === 'complete') {
      return;
    }
    await abortableSleep(250, signal, pause);
  }
  throw new Error(`Navigation timeout for URL: ${url}`);
}

async function uploadFileToInput(
  tabId: number,
  selector: string,
  fileValue: unknown,
  fallbackName?: string,
  fallbackMime?: string,
): Promise<void> {
  if (!(fileValue instanceof Blob)) {
    throw new Error(`uploadFile variable is not a File or Blob.`);
  }
  const buffer = await fileValue.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buffer));
  const name =
    fileValue instanceof File
      ? fileValue.name
      : fallbackName || 'upload.bin';
  const mime = fileValue.type || fallbackMime || 'application/octet-stream';

  const ok = await executeInPage(
    tabId,
    (sel: string, byteArr: number[], fileName: string, mimeType: string) => {
      const input = document.querySelector<HTMLInputElement>(sel);
      if (!input || input.type !== 'file') return false;
      const file = new File([new Uint8Array(byteArr)], fileName, {
        type: mimeType,
      });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    [selector, bytes, name, mime],
  );
  if (!ok) {
    throw new Error(`Could not attach file to <input type="file"> at "${selector}"`);
  }
}

async function extractFromPage(
  tabId: number,
  selector: string,
  attribute?: string,
): Promise<string | null> {
  const result = await executeInPage(
    tabId,
    (sel: string, attr?: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      if (attr) return el.getAttribute(attr);
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        return el.value;
      }
      return (el.textContent ?? '').trim();
    },
    [selector, attribute],
  );
  return result ?? null;
}

async function runHttpRequest(
  action: Extract<Action, { type: 'httpRequest' | 'api' }>,
  vars: Record<string, unknown>,
  options?: RunOptions,
): Promise<{ status: number; ok: boolean; data: unknown }> {
  const url = interpolateString(action.url, vars);
  const maxRetries = action.maxRetries ?? 5;
  const retryOn429 = action.retryOn429 ?? true;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options?.pause) await options.pause.waitIfPaused(options.signal);
    checkAborted(options?.signal);

    const headers: Record<string, string> = {};
    if (action.headers) {
      for (const [k, v] of Object.entries(action.headers)) {
        headers[k] = interpolateString(v, vars);
      }
    }

    let body: BodyInit | undefined;
    if (action.formData) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(action.formData)) {
        const varMatch = v.match(/^{{s*([^}]+?)s*}}$/);
        const rawVal = varMatch?.[1] ? getPathValue(vars, varMatch[1]) : undefined;
        if (rawVal instanceof Blob) {
          fd.append(k, rawVal, rawVal instanceof File ? rawVal.name : k);
        } else {
          fd.append(k, interpolateString(v, vars));
        }
      }
      body = fd;
    } else if (action.body !== undefined) {
      const resolved = interpolateUnknown(action.body, vars);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      body = typeof resolved === 'string' ? resolved : JSON.stringify(resolved);
    }

    const res = await fetch(url, {
      method: action.method,
      headers,
      body,
      credentials: action.credentials ?? 'include',
      signal: options?.signal,
    });

    if (res.status === 429 && retryOn429 && attempt < maxRetries) {
      const ra = res.headers.get('retry-after');
      const parsed = ra ? Number(ra) : NaN;
      const waitSec = Number.isFinite(parsed)
        ? Math.min(Math.max(Math.ceil(parsed), 5), 120) + 1
        : 31;
      options?.onLog?.(
        'warn',
        `HTTP 429 on ${action.method} ${url} — waiting ${waitSec}s (attempt ${attempt + 1}/${maxRetries})`,
      );
      for (let s = waitSec; s > 0; s--) {
        options?.onRateLimit?.(s, url);
        await abortableSleep(1000, options?.signal, options?.pause);
      }
      options?.onRateLimit?.(0, '');
      continue;
    }

    const ct = res.headers.get('content-type') ?? '';
    const data = ct.includes('application/json')
      ? await res.json().catch(() => null)
      : await res.text().catch(() => '');

    return { status: res.status, ok: res.ok, data };
  }

  throw new Error(`HTTP 429 persisted after ${maxRetries} retries for ${url}`);
}

export async function executeAction(
  tabId: number,
  action: Action,
  options?: RunOptions,
): Promise<void> {
  const vars = options?.vars ?? {};
  const log = (level: LogLevel, msg: string) => options?.onLog?.(level, msg);

  if (options?.pause) await options.pause.waitIfPaused(options.signal);
  checkAborted(options?.signal);

  switch (action.type) {
    case 'click': {
      const text = interpolateString(action.text, vars);
      await click(tabId, text);
      log('info', `Clicked "${text}"`);
      break;
    }
    case 'type': {
      const text = interpolateString(action.text, vars);
      const value = interpolateString(action.value, vars);
      await reactSafeTypeInTab(tabId, text, value, false);
      log('info', `Typed into "${text}"`);
      break;
    }
    case 'wait': {
      await abortableSleep(action.ms, options?.signal, options?.pause);
      break;
    }
    case 'waitFor': {
      const text = interpolateString(action.text, vars);
      await waitForText(
        tabId,
        text,
        action.timeout,
        options?.signal,
        options?.pause,
      );
      log('info', `Found text "${text}"`);
      break;
    }
    case 'navigate': {
      const url = interpolateString(action.url, vars);
      await navigateTab(
        tabId,
        url,
        action.waitUntil,
        action.timeout,
        options?.signal,
        options?.pause,
      );
      log('info', `Navigated to ${url}`);
      break;
    }
    case 'clickSelector': {
      const sel = interpolateString(action.selector, vars);
      await clickSelector(tabId, sel);
      log('info', `Clicked selector "${sel}"`);
      break;
    }
    case 'typeSelector': {
      const sel = interpolateString(action.selector, vars);
      const val = interpolateString(action.value, vars);
      await reactSafeTypeInTab(tabId, sel, val, true);
      log('info', `Typed into selector "${sel}"`);
      break;
    }
    case 'waitForSelector': {
      const sel = interpolateString(action.selector, vars);
      await waitForSelector(
        tabId,
        sel,
        action.timeout,
        options?.signal,
        options?.pause,
      );
      log('info', `Found selector "${sel}"`);
      break;
    }
    case 'select': {
      const target = interpolateString(action.target, vars);
      const val = interpolateString(action.value, vars);
      await selectOption(tabId, target, val, action.by ?? 'label');
      log('info', `Selected "${val}" in "${target}"`);
      break;
    }
    case 'uploadFile': {
      const sel = interpolateString(action.selector, vars);
      const fileVal = getPathValue(vars, action.fileVar);
      await uploadFileToInput(
        tabId,
        sel,
        fileVal,
        action.fileName,
        action.mimeType,
      );
      log('info', `Uploaded file from ${action.fileVar} into "${sel}"`);
      break;
    }
    case 'httpRequest':
    case 'api': {
      const res = await runHttpRequest(action, vars, options);
      if (action.saveAs) {
        vars[action.saveAs] = res.data;
        vars[`${action.saveAs}Status`] = res.status;
      }
      log(
        res.ok ? 'success' : 'warn',
        `${action.method} ${interpolateString(action.url, vars)} -> HTTP ${res.status}`,
      );
      break;
    }
    case 'extract': {
      const sel = interpolateString(action.selector, vars);
      const value = await extractFromPage(tabId, sel, action.attribute);
      vars[action.saveAs] = value;
      log('info', `Extracted ${action.saveAs} = ${JSON.stringify(value)}`);
      break;
    }
    case 'setVar': {
      vars[action.name] = interpolateUnknown(action.value, vars);
      break;
    }
    case 'forEach':
    case 'loop': {
      const rawItems = getPathValue(vars, action.itemsVar);
      const items = Array.isArray(rawItems) ? rawItems : [];
      const itemVar = action.itemVar || 'item';
      const indexVar = action.indexVar || 'index';
      for (let i = 0; i < items.length; i++) {
        vars[itemVar] = items[i];
        vars[indexVar] = i;
        for (const step of action.steps) {
          await executeAction(tabId, step, { ...options, vars });
        }
      }
      break;
    }
    case 'if': {
      const branch = evaluateCondition(action.condition, vars)
        ? action.then
        : (action.else ?? []);
      for (const step of branch) {
        await executeAction(tabId, step, { ...options, vars });
      }
      break;
    }
    case 'log': {
      log(action.level ?? 'info', interpolateString(action.message, vars));
      break;
    }
  }
}

export async function runScript(
  tabId: number,
  script: Script,
  options?: RunOptions,
): Promise<Record<string, unknown>> {
  const vars: Record<string, unknown> = { ...(options?.vars ?? {}) };
  const merged: RunOptions = { ...options, vars };

  for (let i = 0; i < script.length; i++) {
    const action = script[i];
    if (!action) continue;
    if (merged.pause) await merged.pause.waitIfPaused(merged.signal);
    checkAborted(merged.signal);
    merged.onStep?.(i, script.length, action);
    await executeAction(tabId, action, merged);
  }

  return vars;
}

const VALID_ACTION_TYPES = new Set([
  'click',
  'type',
  'wait',
  'waitFor',
  'navigate',
  'clickSelector',
  'typeSelector',
  'waitForSelector',
  'select',
  'uploadFile',
  'httpRequest',
  'api',
  'extract',
  'setVar',
  'forEach',
  'loop',
  'if',
  'log',
]);

export function validateScript(raw: unknown): {
  valid: boolean;
  errors: string[];
  script?: Script;
} {
  const errors: string[] = [];
  if (!Array.isArray(raw)) {
    return { valid: false, errors: ['Script must be a JSON array of actions.'] };
  }

  const validateList = (list: unknown[], prefix: string) => {
    list.forEach((item, idx) => {
      const loc = `${prefix}[${idx}]`;
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`${loc}: must be an object.`);
        return;
      }
      const a = item as Record<string, unknown>;
      if (typeof a.type !== 'string' || !VALID_ACTION_TYPES.has(a.type)) {
        errors.push(`${loc}: invalid or missing "type" (${String(a.type)}).`);
        return;
      }
      if (a.type === 'click' && typeof a.text !== 'string') {
        errors.push(`${loc} (click): requires string "text".`);
      }
      if (a.type === 'type' && (typeof a.text !== 'string' || typeof a.value !== 'string')) {
        errors.push(`${loc} (type): requires string "text" and "value".`);
      }
      if (a.type === 'wait' && typeof a.ms !== 'number') {
        errors.push(`${loc} (wait): requires number "ms".`);
      }
      if (a.type === 'waitFor' && typeof a.text !== 'string') {
        errors.push(`${loc} (waitFor): requires string "text".`);
      }
      if (a.type === 'navigate' && typeof a.url !== 'string') {
        errors.push(`${loc} (navigate): requires string "url".`);
      }
      if ((a.type === 'clickSelector' || a.type === 'waitForSelector') && typeof a.selector !== 'string') {
        errors.push(`${loc} (${a.type}): requires string "selector".`);
      }
      if (a.type === 'typeSelector' && (typeof a.selector !== 'string' || typeof a.value !== 'string')) {
        errors.push(`${loc} (typeSelector): requires string "selector" and "value".`);
      }
      if (a.type === 'select' && (typeof a.target !== 'string' || typeof a.value !== 'string')) {
        errors.push(`${loc} (select): requires string "target" and "value".`);
      }
      if (a.type === 'uploadFile' && (typeof a.selector !== 'string' || typeof a.fileVar !== 'string')) {
        errors.push(`${loc} (uploadFile): requires string "selector" and "fileVar".`);
      }
      if ((a.type === 'httpRequest' || a.type === 'api') && (typeof a.method !== 'string' || typeof a.url !== 'string')) {
        errors.push(`${loc} (${a.type}): requires string "method" and "url".`);
      }
      if (a.type === 'extract' && (typeof a.selector !== 'string' || typeof a.saveAs !== 'string')) {
        errors.push(`${loc} (extract): requires string "selector" and "saveAs".`);
      }
      if (a.type === 'setVar' && typeof a.name !== 'string') {
        errors.push(`${loc} (setVar): requires string "name".`);
      }
      if ((a.type === 'forEach' || a.type === 'loop')) {
        if (typeof a.itemsVar !== 'string') {
          errors.push(`${loc} (${a.type}): requires string "itemsVar".`);
        }
        if (!Array.isArray(a.steps)) {
          errors.push(`${loc} (${a.type}): requires array "steps".`);
        } else {
          validateList(a.steps, `${loc}.steps`);
        }
      }
      if (a.type === 'if') {
        if (!a.condition || typeof a.condition !== 'object') {
          errors.push(`${loc} (if): requires "condition" object.`);
        }
        if (!Array.isArray(a.then)) {
          errors.push(`${loc} (if): requires array "then".`);
        } else {
          validateList(a.then, `${loc}.then`);
        }
        if (a.else !== undefined) {
          if (!Array.isArray(a.else)) {
            errors.push(`${loc} (if): "else" must be an array.`);
          } else {
            validateList(a.else, `${loc}.else`);
          }
        }
      }
      if (a.type === 'log' && typeof a.message !== 'string') {
        errors.push(`${loc} (log): requires string "message".`);
      }
    });
  };

  validateList(raw, 'script');
  return errors.length === 0
    ? { valid: true, errors: [], script: raw as Script }
    : { valid: false, errors };
}
