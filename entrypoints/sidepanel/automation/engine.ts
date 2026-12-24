import { browser } from 'wxt/browser';
import type {
  Action,
  Condition,
  DataRow,
  ExtractField,
  LogLevel,
  PauseController,
  RunOptions,
  Script,
} from './types';

export class AutomationAbortedError extends Error {
  constructor(message = 'Run stopped.') {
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

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AutomationAbortedError();
}

async function checkpoint(options: RunOptions): Promise<void> {
  checkAborted(options.signal);
  if (options.pause) await options.pause.waitIfPaused(options.signal);
  checkAborted(options.signal);
}

/** Waits for something only a person can finish, and gives up as soon as the run is stopped. */
function untilStopped<T>(work: Promise<T>, options: RunOptions): Promise<T> {
  checkAborted(options.signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new AutomationAbortedError());
    options.signal?.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => options.signal?.removeEventListener('abort', onAbort));
  });
}

export async function abortableSleep(ms: number, options: RunOptions): Promise<void> {
  const end = Date.now() + Math.max(0, ms);
  do {
    await checkpoint(options);
    const remaining = end - Date.now();
    if (remaining <= 0) break;
    const chunk = Math.min(remaining, 200);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        options.signal?.removeEventListener('abort', onAbort);
        resolve();
      }, chunk);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new AutomationAbortedError());
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });
    });
  } while (Date.now() < end);
}

// ---------------------------------------------------------------------------
// Variables & interpolation
// ---------------------------------------------------------------------------

export function getPathValue(vars: Record<string, unknown>, path: string): unknown {
  const parts = path
    .trim()
    .replace(/\[(\w+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let cur: unknown = vars;
  for (const part of parts) {
    if (cur == null) return undefined;
    if (typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function valueToString(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (val instanceof File) return val.name;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export function interpolateString(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr: string) =>
    valueToString(getPathValue(vars, expr)),
  );
}

function interpolateUnknown(value: unknown, vars: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    const whole = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (whole?.[1]) return getPathValue(vars, whole[1]);
    return interpolateString(value, vars);
  }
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

function evaluateCondition(condition: Condition, vars: Record<string, unknown>): boolean {
  const actual = getPathValue(vars, interpolateString(condition.var, vars));
  const expected =
    condition.value !== undefined ? interpolateString(String(condition.value), vars) : '';
  const actualStr = valueToString(actual);
  const present =
    actual !== undefined &&
    actual !== null &&
    actual !== '' &&
    actual !== false &&
    !(Array.isArray(actual) && actual.length === 0);
  switch (condition.op) {
    case 'exists':
    case 'truthy':
      return present;
    case 'notExists':
    case 'falsy':
      return !present;
    case 'eq':
      return actualStr.trim().toLowerCase() === expected.trim().toLowerCase();
    case 'neq':
      return actualStr.trim().toLowerCase() !== expected.trim().toLowerCase();
    case 'contains':
      return actualStr.toLowerCase().includes(expected.toLowerCase());
    case 'notContains':
      return !actualStr.toLowerCase().includes(expected.toLowerCase());
    case 'gt':
      return Number(actualStr) > Number(expected);
    case 'lt':
      return Number(actualStr) < Number(expected);
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Page-world helpers. This function is serialized into the active tab, so it
// must be fully self-contained (no imports, no outer variables).
// ---------------------------------------------------------------------------

interface PageCommand {
  op: string;
  [key: string]: unknown;
}

interface PageResult {
  ok: boolean;
  found?: boolean;
  error?: string;
  value?: unknown;
  rows?: Array<Record<string, string>>;
  count?: number;
}

function pageAgent(cmd: PageCommand): PageResult {
  type El = HTMLElement;

  const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const low = (s: string | null | undefined) => norm(s).toLowerCase();

  const isVisible = (el: Element | null): boolean => {
    if (!el) return false;
    const h = el as HTMLElement;
    if (h.hidden && !(h instanceof HTMLInputElement && h.type === 'file')) return false;
    const style = window.getComputedStyle(h);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (h instanceof HTMLInputElement && h.type === 'file') return true;
    const rect = h.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0 || h.getClientRects().length > 0;
  };

  const safeQueryAll = (selector: string, root: ParentNode = document): Element[] => {
    try {
      return Array.from(root.querySelectorAll(selector));
    } catch {
      return [];
    }
  };

  const looksLikeSelector = (s: string) =>
    /^[#.\[]/.test(s) || /^[a-z][\w-]*[\[.#:>\s]/i.test(s) || /[>~]/.test(s) || /^:/.test(s);

  const textMatches = (candidate: string, target: string, mode: string) => {
    const c = low(candidate);
    const t = low(target);
    if (!t) return false;
    if (mode === 'exact') return c === t;
    if (mode === 'contains') return c.includes(t);
    return c === t;
  };

  const CLICKABLE =
    'button, a, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], summary, label, input[type="submit"], input[type="button"], input[type="radio"], input[type="checkbox"], [aria-pressed], [tabindex]';

  const elementLabel = (el: Element): string[] => {
    const out: string[] = [];
    const text = norm((el as HTMLElement).innerText ?? el.textContent);
    if (text) out.push(text);
    const aria = el.getAttribute('aria-label');
    if (aria) out.push(aria);
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const t = labelledBy
        .split(/\s+/)
        .map((id) => norm(document.getElementById(id)?.textContent))
        .join(' ');
      if (t) out.push(t);
    }
    if (el instanceof HTMLInputElement) {
      if (el.value) out.push(el.value);
      if (el.placeholder) out.push(el.placeholder);
    }
    const title = el.getAttribute('title');
    if (title) out.push(title);
    return out;
  };

  const findClickable = (text: string, mode: string, index: number): El | null => {
    if (looksLikeSelector(text)) {
      const bySel = safeQueryAll(text).filter(isVisible) as El[];
      if (bySel.length) return bySel[index] ?? null;
    }
    const all = (Array.from(document.querySelectorAll(CLICKABLE)) as El[]).filter(isVisible);
    const modes = mode === 'auto' ? ['exact', 'contains'] : [mode];
    for (const m of modes) {
      const hits = all.filter((el) => elementLabel(el).some((l) => textMatches(l, text, m)));
      if (hits.length) {
        // Prefer the smallest (most specific) element for contains matches.
        if (m === 'contains') {
          hits.sort((a, b) => norm(a.innerText).length - norm(b.innerText).length);
        }
        return hits[index] ?? hits[0] ?? null;
      }
    }
    // Last resort: any visible element whose own text matches exactly, then click it.
    const generic = (Array.from(document.querySelectorAll('body *')) as El[]).filter(
      (el) => isVisible(el) && low(el.innerText) === low(text) && el.children.length <= 3,
    );
    return generic[index] ?? null;
  };

  const labelTextOf = (el: Element): string[] => {
    const out: string[] = [];
    const id = el.getAttribute('id');
    if (id) {
      for (const l of safeQueryAll('label[for="' + CSS.escape(id) + '"]')) out.push(norm(l.textContent));
    }
    const wrap = el.closest('label');
    if (wrap) out.push(norm(wrap.textContent));
    const aria = el.getAttribute('aria-label');
    if (aria) out.push(aria);
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      out.push(
        labelledBy
          .split(/\s+/)
          .map((x) => norm(document.getElementById(x)?.textContent))
          .join(' '),
      );
    }
    // DareHop-style fields: <label class="field"><span class="lbl">Title</span><input/></label>
    const field = el.closest('.field, .form-field, [class*="field"]');
    if (field) {
      const lbl = field.querySelector('.lbl, label, legend');
      if (lbl) out.push(norm(lbl.textContent));
    }
    const prev = el.previousElementSibling;
    if (prev && /^(LABEL|SPAN|DIV|P)$/.test(prev.tagName)) out.push(norm(prev.textContent));
    return out.filter(Boolean);
  };

  const FIELD_SELECTOR =
    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]), textarea, [contenteditable="true"], [contenteditable=""]';

  const findField = (target: string): HTMLElement | null => {
    if (looksLikeSelector(target)) {
      const bySel = safeQueryAll(target).find(isVisible) as HTMLElement | undefined;
      if (bySel) return bySel;
    }
    const fields = (safeQueryAll(FIELD_SELECTOR) as HTMLElement[]).filter(isVisible);
    const t = low(target);
    const score = (el: HTMLElement): number => {
      const labels = labelTextOf(el).map(low);
      if (labels.some((l) => l === t)) return 3;
      const attrs = [
        el.getAttribute('placeholder'),
        el.getAttribute('name'),
        el.getAttribute('id'),
      ].map(low);
      if (attrs.some((a) => a === t)) return 3;
      if (labels.some((l) => l.startsWith(t))) return 2;
      if (labels.some((l) => l.includes(t)) || attrs.some((a) => a.includes(t))) return 1;
      return 0;
    };
    let best: HTMLElement | null = null;
    let bestScore = 0;
    for (const f of fields) {
      const s = score(f);
      if (s > bestScore) {
        best = f;
        bestScore = s;
        if (s === 3) break;
      }
    }
    return best;
  };

  const setNativeValue = (el: HTMLElement, value: string, clear: boolean) => {
    el.focus();
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      const next = clear ? value : (el.value ?? '') + value;
      if (setter) setter.call(el, next);
      else el.value = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
    } else if (el.isContentEditable) {
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }
  };

  const clickEl = (el: El) => {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  };

  const readValue = (el: Element, attribute?: string): string => {
    if (attribute === 'href' || attribute === 'src') {
      const raw = (el as HTMLAnchorElement).href || el.getAttribute(attribute) || '';
      return raw;
    }
    if (attribute) return el.getAttribute(attribute) ?? '';
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
    if (el instanceof HTMLSelectElement) return el.options[el.selectedIndex]?.text ?? el.value;
    return norm((el as HTMLElement).innerText ?? el.textContent);
  };

  const findBySelectorOrText = (selector?: string, text?: string): Element | null => {
    if (selector) return safeQueryAll(selector).find(isVisible) ?? safeQueryAll(selector)[0] ?? null;
    if (text) return findClickable(text, 'auto', 0);
    return null;
  };

  switch (cmd.op) {
    case 'ping':
      return { ok: true, value: document.readyState };

    case 'hasText': {
      const t = low(String(cmd.text ?? ''));
      const body = low(document.body?.innerText ?? '');
      return { ok: true, found: body.includes(t) };
    }

    case 'hasSelector': {
      const els = safeQueryAll(String(cmd.selector ?? ''));
      return { ok: true, found: els.some(isVisible) };
    }

    case 'click': {
      const el = findClickable(String(cmd.text ?? ''), String(cmd.match ?? 'auto'), Number(cmd.index ?? 0));
      if (!el) return { ok: false, found: false };
      clickEl(el);
      return { ok: true, value: norm(el.innerText) || el.getAttribute('aria-label') || '' };
    }

    case 'clickSelector': {
      const els = safeQueryAll(String(cmd.selector ?? '')) as El[];
      const el = els[Number(cmd.index ?? 0)];
      if (!el) return { ok: false, found: false };
      clickEl(el);
      return { ok: true };
    }

    case 'type':
    case 'typeSelector': {
      const el =
        cmd.op === 'typeSelector'
          ? ((safeQueryAll(String(cmd.selector ?? ''))[0] as HTMLElement | undefined) ?? null)
          : findField(String(cmd.text ?? ''));
      if (!el) return { ok: false, found: false };
      setNativeValue(el, String(cmd.value ?? ''), cmd.clear !== false);
      return { ok: true };
    }

    case 'selectProbe': {
      // Returns { kind: 'native' | 'combobox' | 'chips' | 'radio', ... }
      const target = String(cmd.target ?? '');
      let root: Element | null = null;
      if (cmd.selector) root = safeQueryAll(String(cmd.selector))[0] ?? null;
      if (!root && target) {
        if (looksLikeSelector(target)) root = safeQueryAll(target)[0] ?? null;
      }
      const t = low(target);
      if (!root) {
        const candidates = safeQueryAll('select, [role="combobox"]');
        root =
          candidates.find((c) => labelTextOf(c).some((l) => low(l) === t)) ??
          candidates.find((c) => labelTextOf(c).some((l) => low(l).includes(t))) ??
          null;
      }
      if (!root && target) {
        // Chip groups / radio groups labelled by a label/legend/span
        const labels = safeQueryAll('label, legend, span.lbl, .lbl, [role="group"]');
        const lab = labels.find((l) => low(l.textContent) === t) ?? labels.find((l) => low(l.textContent).startsWith(t));
        const container = lab?.closest('.field, fieldset, [role="group"], div') ?? null;
        if (container) {
          const chips = safeQueryAll('button, [role="radio"], [aria-pressed], input[type="radio"]', container);
          if (chips.length) root = container;
        }
      }
      if (!root) return { ok: false, found: false };
      if (root instanceof HTMLSelectElement) {
        const want = low(String(cmd.value ?? ''));
        const opt =
          Array.from(root.options).find((o) => low(o.value) === want || low(o.textContent) === want) ??
          Array.from(root.options).find((o) => low(o.textContent).includes(want));
        if (!opt) return { ok: false, found: true, error: 'option not found' };
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
        if (setter) setter.call(root, opt.value);
        else root.value = opt.value;
        root.dispatchEvent(new Event('input', { bubbles: true }));
        root.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, value: 'native' };
      }
      const combo = root.matches('[role="combobox"]') ? root : root.querySelector('[role="combobox"]');
      if (combo) {
        if (combo.getAttribute('aria-expanded') !== 'true') clickEl(combo as El);
        return { ok: true, value: 'combobox' };
      }
      const want = low(String(cmd.value ?? ''));
      const choices = safeQueryAll('button, [role="radio"], [aria-pressed], label', root) as El[];
      const hit =
        choices.find((c) => low(c.textContent) === want) ??
        choices.find((c) => low(c.textContent).startsWith(want)) ??
        (safeQueryAll('input[type="radio"]', root) as HTMLInputElement[]).find(
          (r) => low(r.value) === want || low(r.closest('label')?.textContent).startsWith(want),
        );
      if (!hit) return { ok: false, found: true, error: 'choice not found' };
      clickEl(hit as El);
      return { ok: true, value: 'chips' };
    }

    case 'selectOption': {
      const want = low(String(cmd.value ?? ''));
      const options = (safeQueryAll('[role="option"], [role="listbox"] li, .sel-it') as El[]).filter(isVisible);
      const labelOf = (o: Element) => {
        const first = o.querySelector('span');
        return low(first?.textContent ?? o.textContent);
      };
      const hit =
        options.find((o) => labelOf(o) === want || low(o.textContent) === want) ??
        options.find((o) => labelOf(o).startsWith(want)) ??
        options.find((o) => low(o.textContent).includes(want));
      if (!hit) return { ok: false, found: options.length > 0 };
      clickEl(hit);
      return { ok: true };
    }

    case 'closePopups': {
      const open = safeQueryAll('[role="combobox"][aria-expanded="true"]');
      for (const c of open) {
        c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      return { ok: true };
    }

    case 'findFileInput': {
      const inputs = safeQueryAll('input[type="file"]') as HTMLInputElement[];
      if (!inputs.length) return { ok: false, found: false };
      let idx = -1;
      if (cmd.selector) {
        const wanted = safeQueryAll(String(cmd.selector))[0];
        idx = inputs.findIndex((i) => i === wanted);
      }
      const fileName = low(String(cmd.fileName ?? ''));
      const fileType = low(String(cmd.fileType ?? ''));
      // Without a hint from the script, pick the input whose "accept" list allows this file:
      // ".pdf" by extension, "image/*" by kind, or the exact type.
      if (idx < 0 && !cmd.accept && (fileName || fileType)) {
        idx = inputs.findIndex((i) =>
          low(i.getAttribute('accept'))
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .some((t) =>
              t.startsWith('.')
                ? fileName.endsWith(t)
                : t.endsWith('/*')
                  ? fileType.startsWith(t.slice(0, -1))
                  : t === fileType,
            ),
        );
      }
      const hint = low(String(cmd.accept || fileType || fileName));
      if (idx < 0 && hint) {
        idx = inputs.findIndex((i) => {
          const a = low(i.getAttribute('accept'));
          if (!a) return false;
          if (hint.includes('zip')) return a.includes('zip');
          if (hint.includes('image') || hint.includes('cover') || hint.includes('png')) return a.includes('image') || a.includes('png');
          return a.includes(hint);
        });
      }
      if (idx < 0) idx = 0;
      const el = inputs[idx]!;
      el.setAttribute('data-flowpilot-file', String(idx));
      return { ok: true, value: idx, count: inputs.length };
    }

    case 'scroll': {
      const to = String(cmd.to ?? '');
      const sel = cmd.selector ? String(cmd.selector) : '';
      if (sel) {
        const el = safeQueryAll(sel)[0] as HTMLElement | undefined;
        if (!el) return { ok: false, found: false };
        if (to === 'bottom') el.scrollTop = el.scrollHeight;
        else if (to === 'top') el.scrollTop = 0;
        else el.scrollIntoView({ block: 'center' });
        window.scrollTo(0, document.documentElement.scrollHeight === window.innerHeight ? 0 : window.scrollY);
        return { ok: true };
      }
      if (to === 'top') window.scrollTo(0, 0);
      else if (to === 'bottom') window.scrollTo(0, document.documentElement.scrollHeight);
      else window.scrollBy(0, Number(cmd.y ?? window.innerHeight));
      return { ok: true };
    }

    case 'pressKey': {
      let el: Element | null = null;
      if (cmd.selector) el = safeQueryAll(String(cmd.selector))[0] ?? null;
      else if (cmd.text) el = findField(String(cmd.text));
      const target = (el ?? document.activeElement ?? document.body) as HTMLElement;
      const key = String(cmd.key ?? 'Enter');
      const init = { key, code: key, bubbles: true, cancelable: true };
      const down = target.dispatchEvent(new KeyboardEvent('keydown', init));
      target.dispatchEvent(new KeyboardEvent('keypress', init));
      target.dispatchEvent(new KeyboardEvent('keyup', init));
      if (key === 'Enter' && down) {
        const form = target.closest('form');
        if (form && target instanceof HTMLInputElement) form.requestSubmit?.();
      }
      return { ok: true };
    }

    case 'extract': {
      const el = findBySelectorOrText(cmd.selector ? String(cmd.selector) : undefined, cmd.text ? String(cmd.text) : undefined);
      if (!el) return { ok: false, found: false };
      return { ok: true, value: readValue(el, cmd.attribute ? String(cmd.attribute) : undefined) };
    }

    case 'extractAll': {
      const rows = safeQueryAll(String(cmd.selector ?? ''));
      const fields = (cmd.fields ?? null) as Record<string, ExtractField> | null;
      const autoColumns = cmd.columns !== false;
      const limit = Number(cmd.limit ?? 0);
      const out: Array<Record<string, string>> = [];

      const headerFor = (row: Element): string[] => {
        const table = row.closest('table');
        if (!table) return [];
        return Array.from(table.querySelectorAll('thead th')).map((th) => norm(th.textContent));
      };

      for (const row of rows) {
        if (row.getAttribute('aria-hidden') === 'true') continue;
        const rec: Record<string, string> = {};
        if (fields) {
          for (const [name, spec] of Object.entries(fields)) {
            const s = typeof spec === 'string' ? { selector: spec } : spec;
            if (s.column) {
              const headers = headerFor(row);
              const ci = headers.findIndex((h) => low(h) === low(s.column));
              const cell = ci >= 0 ? row.children[ci] : null;
              rec[name] = cell ? readValue(cell, s.attribute) : '';
            } else if (s.selector) {
              const isSelf = s.selector === ':scope' || s.selector === '.';
              const el = isSelf ? row : safeQueryAll(s.selector, row)[0];
              rec[name] = el ? readValue(el, s.attribute) : '';
            } else {
              rec[name] = readValue(row, s.attribute);
            }
          }
        }
        if (!fields || autoColumns) {
          const headers = headerFor(row);
          if (headers.length && row.children.length) {
            Array.from(row.children).forEach((cell, i) => {
              const key = headers[i] || 'column' + (i + 1);
              if (!(key in rec)) rec[key] = norm((cell as HTMLElement).innerText ?? cell.textContent);
            });
          }
        }
        if (!fields && !Object.keys(rec).length) {
          rec.text = norm((row as HTMLElement).innerText ?? row.textContent);
        }
        const link =
          row instanceof HTMLAnchorElement ? row : row.querySelector('a[href]');
        if (link && !('link' in rec)) rec.link = (link as HTMLAnchorElement).href;
        if (Object.values(rec).every((v) => !v)) continue;
        out.push(rec);
        if (limit > 0 && out.length >= limit) break;
      }
      return { ok: true, rows: out, count: out.length };
    }

    default:
      return { ok: false, error: 'Unknown page op: ' + cmd.op };
  }
}

// A file travels to the page as base64 inside executeScript arguments, and one extension
// message cannot carry a whole large build. So the file is sent in parts: each part is
// parked in the tab's isolated world, then the parts are joined into one File.
const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;

/** Runs in the tab. Decodes one part of a file and keeps it until the file is attached. */
function stashFileChunkInPage(uploadId: string, base64: string): PageResult {
  const scope = globalThis as unknown as {
    __flowpilotUploads?: Record<string, Array<Uint8Array<ArrayBuffer>>>;
  };
  const uploads = (scope.__flowpilotUploads ??= {});
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  (uploads[uploadId] ??= []).push(bytes);
  return { ok: true };
}

/** Runs in the tab. Drops the parts of an upload that was stopped or failed. */
function discardUploadInPage(uploadId: string): PageResult {
  const scope = globalThis as unknown as { __flowpilotUploads?: Record<string, unknown> };
  if (scope.__flowpilotUploads) delete scope.__flowpilotUploads[uploadId];
  return { ok: true };
}

/** Runs in the tab. Joins the parked parts into a File and puts it on the marked file input. */
function attachFileInPage(
  marker: string,
  uploadId: string,
  fileName: string,
  mimeType: string,
  expectedSize: number,
): PageResult {
  const scope = globalThis as unknown as {
    __flowpilotUploads?: Record<string, Array<Uint8Array<ArrayBuffer>>>;
  };
  const parts = scope.__flowpilotUploads?.[uploadId] ?? [];
  if (scope.__flowpilotUploads) delete scope.__flowpilotUploads[uploadId];
  const input = document.querySelector<HTMLInputElement>(
    'input[type="file"][data-flowpilot-file="' + marker + '"]',
  );
  if (!input) return { ok: false, found: false };
  const file = new File(parts, fileName, { type: mimeType });
  // The parts are lost if the page reloads mid-transfer; never attach a truncated file.
  if (file.size !== expectedSize) {
    input.removeAttribute('data-flowpilot-file');
    return { ok: false, found: true, error: 'the page changed while the file was being sent' };
  }
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.removeAttribute('data-flowpilot-file');
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

async function activeTabId(): Promise<number> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) throw new Error('No active browser tab found.');
  return tab.id;
}

async function inPage(tabId: number, cmd: PageCommand): Promise<PageResult> {
  const results = await browser.scripting.executeScript({
    target: { tabId },
    func: pageAgent,
    args: [cmd],
  });
  return (results[0]?.result as PageResult | undefined) ?? { ok: false, error: 'No result from page' };
}

/** Runs one of the self-contained page functions in the tab with the given arguments. */
async function callInPage<Args extends unknown[]>(
  tabId: number,
  func: (...args: Args) => PageResult,
  args: Args,
): Promise<PageResult> {
  const results = await browser.scripting.executeScript({ target: { tabId }, func, args });
  return (results[0]?.result as PageResult | undefined) ?? { ok: false, error: 'No result from page' };
}

async function pollUntil(
  fn: () => Promise<boolean>,
  timeout: number,
  options: RunOptions,
  errorMessage: string,
): Promise<void> {
  const start = Date.now();
  for (;;) {
    await checkpoint(options);
    if (await fn()) return;
    if (Date.now() - start >= timeout) throw new Error(errorMessage);
    await abortableSleep(200, options);
  }
}

function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function guessMime(name: string, fallback: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return fallback || 'application/octet-stream';
}

function countSteps(script: Script): number {
  let n = 0;
  for (const a of script) {
    n++;
    if (a.type === 'forEach' || a.type === 'loop' || a.type === 'group') n += countSteps(a.steps);
    if (a.type === 'if') n += countSteps(a.then) + countSteps(a.else ?? []);
  }
  return n;
}

interface RunState {
  vars: Record<string, unknown>;
  /** Extracted Data table. `source` records which step produced a row, so extractAll can replace its own rows. */
  data: Array<{ source: string; row: DataRow }>;
  done: number;
  /** Steps expected to run. Starts as a static count and is corrected as loops and branches resolve. */
  total: number;
  options: RunOptions;
}

function log(state: RunState, level: LogLevel, message: string) {
  state.options.onLog?.(level, message);
}

function progress(state: RunState) {
  state.options.onProgress?.(Math.min(state.done, state.total), state.total);
}

function tableRows(state: RunState): DataRow[] {
  return state.data.map((d) => d.row);
}

function publishData(state: RunState) {
  state.options.onData?.(tableRows(state));
}

/**
 * After a failure, removes the steps that were planned but never ran from the total.
 * `planned` is the static step count of the block; `doneBefore` / `totalBefore` are the
 * counters as they were when the block started.
 */
function dropSkippedSteps(state: RunState, planned: number, doneBefore: number, totalBefore: number) {
  const plannedNow = planned + (state.total - totalBefore);
  const skipped = plannedNow - (state.done - doneBefore);
  if (skipped > 0) state.total -= skipped;
}

async function waitForTabLoad(tabId: number, timeout: number, options: RunOptions) {
  await pollUntil(
    async () => {
      const tab = await browser.tabs.get(tabId);
      if (tab.status !== 'complete') return false;
      try {
        const r = await inPage(tabId, { op: 'ping' });
        return r.value === 'complete' || r.value === 'interactive';
      } catch {
        return false;
      }
    },
    timeout,
    options,
    'Navigation timed out.',
  );
}

async function execute(tabId: number, raw: Action, state: RunState, depth: number): Promise<void> {
  const options = state.options;
  const vars = state.vars;
  await checkpoint(options);
  state.options.onStep?.(raw, depth);
  const doneBefore = state.done;
  const totalBefore = state.total;
  const S = (v: string | undefined) => (v === undefined ? '' : interpolateString(v, vars));

  try {
    switch (raw.type) {
      case 'click': {
        const text = S(raw.text);
        await pollUntil(
          async () => (await inPage(tabId, { op: 'click', text, match: raw.match ?? 'auto', index: raw.index ?? 0 })).ok,
          raw.timeout ?? 8000,
          options,
          'Could not find clickable element: "' + text + '"',
        );
        log(state, 'info', 'Clicked "' + text + '"');
        break;
      }
      case 'clickSelector': {
        const selector = S(raw.selector);
        await pollUntil(
          async () => (await inPage(tabId, { op: 'clickSelector', selector, index: raw.index ?? 0 })).ok,
          raw.timeout ?? 8000,
          options,
          'Could not find selector: "' + selector + '"',
        );
        log(state, 'info', 'Clicked ' + selector);
        break;
      }
      case 'type':
      case 'typeSelector': {
        const value = S(raw.value);
        const target = raw.type === 'type' ? S(raw.text) : S(raw.selector);
        await pollUntil(
          async () =>
            (
              await inPage(tabId, {
                op: raw.type,
                text: target,
                selector: target,
                value,
                clear: raw.clear !== false,
              })
            ).ok,
          raw.timeout ?? 8000,
          options,
          'Could not find field: "' + target + '"',
        );
        log(state, 'info', 'Typed into "' + target + '"');
        break;
      }
      case 'wait':
        await abortableSleep(raw.ms, options);
        break;
      case 'waitFor': {
        const text = S(raw.text);
        await pollUntil(
          async () => {
            const r = await inPage(tabId, { op: 'hasText', text });
            return raw.hidden ? !r.found : Boolean(r.found);
          },
          raw.timeout ?? 10000,
          options,
          'Timeout waiting for text: "' + text + '"',
        );
        log(state, 'info', (raw.hidden ? 'Text gone: "' : 'Found text "') + text + '"');
        break;
      }
      case 'waitForSelector': {
        const selector = S(raw.selector);
        await pollUntil(
          async () => {
            const r = await inPage(tabId, { op: 'hasSelector', selector });
            return raw.hidden ? !r.found : Boolean(r.found);
          },
          raw.timeout ?? 10000,
          options,
          'Timeout waiting for selector: "' + selector + '"',
        );
        log(state, 'info', (raw.hidden ? 'Selector gone: ' : 'Found selector ') + selector);
        break;
      }
      case 'select': {
        const target = S(raw.target ?? '');
        const selector = raw.selector ? S(raw.selector) : raw.by === 'selector' ? target : '';
        const value = S(raw.value);
        // An empty value would match the first option of any list, so it is refused here.
        if (!value.trim()) throw new Error('Nothing to select in "' + (target || selector) + '": the value is empty.');
        let kind = '';
        await pollUntil(
          async () => {
            const r = await inPage(tabId, { op: 'selectProbe', target, selector, value });
            if (r.ok) kind = String(r.value ?? '');
            return r.ok;
          },
          raw.timeout ?? 8000,
          options,
          'Could not find dropdown "' + (target || selector) + '"',
        );
        if (kind === 'combobox') {
          await abortableSleep(250, options);
          await pollUntil(
            async () => (await inPage(tabId, { op: 'selectOption', value })).ok,
            raw.timeout ?? 5000,
            options,
            'Could not find option "' + value + '" in "' + (target || selector) + '"',
          );
        }
        log(state, 'info', 'Selected "' + value + '" in "' + (target || selector) + '"');
        break;
      }
      case 'uploadFile': {
        if (!options.resolveFile) throw new Error('uploadFile needs a picked local folder.');
        const fileVar = raw.fileVar ? raw.fileVar.replace(/^\{\{\s*|\s*\}\}$/g, '') : undefined;
        const file = await options.resolveFile(
          fileVar,
          raw.file ? S(raw.file) : undefined,
          raw.folder ? S(raw.folder) : undefined,
          vars,
        );
        if (!file) {
          throw new Error(
            'File not found for uploadFile (' + (raw.fileVar ?? raw.file ?? 'no fileVar/file') + ').',
          );
        }
        const findInput = {
          op: 'findFileInput',
          selector: raw.selector ? S(raw.selector) : '',
          accept: raw.accept ? S(raw.accept) : '',
          fileName: file.name,
          fileType: guessMime(file.name, file.type),
        };
        await pollUntil(
          async () => (await inPage(tabId, findInput)).ok,
          raw.timeout ?? 8000,
          options,
          'No <input type="file"> found on the page.',
        );
        const uploadId = 'upload-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        const partCount = Math.ceil(file.size / UPLOAD_CHUNK_BYTES);
        if (partCount > 1) {
          log(state, 'info', 'Sending ' + file.name + ' to the page in ' + partCount + ' parts (' + (file.size / 1048576).toFixed(1) + ' MB)');
        }
        let res: PageResult;
        try {
          for (let offset = 0; offset < file.size; offset += UPLOAD_CHUNK_BYTES) {
            await checkpoint(options);
            const part = await file.slice(offset, offset + UPLOAD_CHUNK_BYTES).arrayBuffer();
            const sent = await callInPage(tabId, stashFileChunkInPage, [uploadId, bytesToBase64(part)]);
            if (!sent.ok) throw new Error('Could not send ' + file.name + ' to the page.');
          }
          // Mark the input again: the page may have re-rendered it while the parts were sent.
          const found = await inPage(tabId, findInput);
          if (!found.ok) throw new Error('The <input type="file"> disappeared before ' + file.name + ' could be attached.');
          res = await callInPage(tabId, attachFileInPage, [
            String(found.value),
            uploadId,
            file.name,
            guessMime(file.name, file.type),
            file.size,
          ]);
        } catch (err) {
          await callInPage(tabId, discardUploadInPage, [uploadId]).catch(() => undefined);
          throw err;
        }
        if (!res.ok) {
          throw new Error('Could not attach ' + file.name + ' to the file input' + (res.error ? ': ' + res.error : '') + '.');
        }
        log(state, 'success', 'Attached file ' + file.name + ' (' + (file.size / 1024).toFixed(0) + ' KB)');
        break;
      }
      case 'navigate': {
        let url = S(raw.url);
        if (url.startsWith('/')) {
          const tab = await browser.tabs.get(tabId);
          if (tab.url) url = new URL(url, tab.url).toString();
        }
        await browser.tabs.update(tabId, { url });
        await abortableSleep(300, options);
        await waitForTabLoad(tabId, raw.timeout ?? 30000, options);
        log(state, 'info', 'Navigated to ' + url);
        break;
      }
      case 'scroll': {
        const times = Math.max(1, raw.times ?? 1);
        for (let i = 0; i < times; i++) {
          const r = await inPage(tabId, {
            op: 'scroll',
            to: raw.to ?? '',
            selector: raw.selector ? S(raw.selector) : '',
            y: raw.y,
          });
          if (!r.ok) throw new Error('Scroll target not found: ' + (raw.selector ?? ''));
          if (times > 1) await abortableSleep(raw.delayMs ?? 600, options);
        }
        break;
      }
      case 'pressKey': {
        const r = await inPage(tabId, {
          op: 'pressKey',
          key: raw.key,
          selector: raw.selector ? S(raw.selector) : '',
          text: raw.text ? S(raw.text) : '',
        });
        if (!r.ok) throw new Error('pressKey failed');
        log(state, 'info', 'Pressed ' + raw.key);
        break;
      }
      case 'extract': {
        const r = await inPage(tabId, {
          op: 'extract',
          selector: raw.selector ? S(raw.selector) : '',
          text: raw.text ? S(raw.text) : '',
          attribute: raw.attribute ?? '',
        });
        if (!r.ok) throw new Error('Nothing found to extract: ' + (raw.selector ?? raw.text ?? ''));
        const value = String(r.value ?? '');
        vars[raw.saveAs] = value;
        state.data.push({ source: 'extract:' + raw.saveAs, row: { field: raw.label ? S(raw.label) : raw.saveAs, value } });
        publishData(state);
        log(state, 'info', 'Extracted ' + raw.saveAs + ' = ' + JSON.stringify(value.slice(0, 120)));
        break;
      }
      case 'extractAll': {
        const selector = S(raw.selector);
        const fields = raw.fields
          ? (interpolateUnknown(raw.fields, vars) as Record<string, ExtractField>)
          : undefined;
        const r = await inPage(tabId, {
          op: 'extractAll',
          selector,
          fields: fields ?? null,
          columns: raw.columns,
          limit: raw.limit ?? 0,
        });
        const rows = (r.rows ?? []) as DataRow[];
        const saveAs = raw.saveAs ?? 'rows';
        const prev = raw.append && Array.isArray(vars[saveAs]) ? (vars[saveAs] as DataRow[]) : [];
        vars[saveAs] = [...prev, ...rows];
        vars[saveAs + 'Count'] = (vars[saveAs] as DataRow[]).length;
        // Without "append", this step replaces the rows it saved earlier under the same name
        // and leaves every other row (other steps, failed loop items) in the table.
        const source = 'extractAll:' + saveAs;
        if (!raw.append) state.data = state.data.filter((d) => d.source !== source);
        for (const row of rows) state.data.push({ source, row });
        publishData(state);
        log(state, rows.length ? 'success' : 'warn', 'extractAll ' + selector + ' → ' + rows.length + ' rows');
        break;
      }
      case 'setVar':
        vars[raw.name] = interpolateUnknown(raw.value, vars);
        break;
      case 'forEach':
      case 'loop': {
        let items: unknown[] = [];
        if (raw.source === '$localFolders') {
          if (!options.getLocalFolders) throw new Error('No local folder support.');
          items = await options.getLocalFolders();
        } else if (raw.source === '$localFiles') {
          if (!options.getLocalFiles) throw new Error('No local folder support.');
          items = await options.getLocalFiles();
        } else if (Array.isArray(raw.items)) {
          items = raw.items.map((i) => interpolateUnknown(i, vars));
        } else if (raw.itemsVar) {
          const v = getPathValue(vars, raw.itemsVar);
          items = Array.isArray(v) ? v : [];
        }
        const itemVar = raw.itemVar || 'item';
        const indexVar = raw.indexVar || 'index';
        log(state, 'info', 'Loop over ' + items.length + ' item(s)');
        // The static count includes the loop body once; it really runs once per item.
        const stepsPerItem = countSteps(raw.steps);
        state.total += stepsPerItem * (items.length - 1);
        progress(state);
        for (let i = 0; i < items.length; i++) {
          await checkpoint(options);
          vars[itemVar] = items[i];
          vars[indexVar] = i;
          vars.itemNumber = i + 1;
          vars.itemCount = items.length;
          const itemDoneBefore = state.done;
          const itemTotalBefore = state.total;
          try {
            for (const step of raw.steps) await execute(tabId, step, state, depth + 1);
          } catch (err) {
            if (err instanceof AutomationAbortedError) throw err;
            if (!raw.continueOnError) throw err;
            dropSkippedSteps(state, stepsPerItem, itemDoneBefore, itemTotalBefore);
            progress(state);
            // Name the item by whatever it has that reads like a name; a row of a table has "Game", a file "name".
            const label =
              ['title', 'name', 'folderName', 'Game', 'text'].map((k) => valueToString(getPathValue(vars, itemVar + '.' + k))).find(Boolean) ||
              (typeof items[i] === 'string' ? (items[i] as string) : String(i + 1));
            const detail = err instanceof Error ? err.message : String(err);
            log(state, 'error', 'Item ' + (i + 1) + ' (' + label + ') failed: ' + detail);
            state.data.push({ source: 'failed', row: { item: label, result: 'failed', detail } });
            publishData(state);
          }
        }
        break;
      }
      case 'if': {
        const taken = evaluateCondition(raw.condition, vars);
        const branch = taken ? raw.then : (raw.else ?? []);
        // Only one branch runs, so take the other one out of the expected total.
        state.total -= countSteps(taken ? (raw.else ?? []) : raw.then);
        for (const step of branch) await execute(tabId, step, state, depth + 1);
        break;
      }
      case 'group':
        for (const step of raw.steps) await execute(tabId, step, state, depth + 1);
        break;
      case 'ask': {
        if (!options.ask) throw new Error('This step asks a question, which only works in the side panel.');
        const question = S(raw.question);
        const choices = raw.options?.length ? raw.options.map((o) => S(o)) : ['Continue'];
        log(state, 'warn', 'Waiting for you: ' + question.split('\n')[0]);
        const answer = await untilStopped(
          options.ask({
            question,
            options: choices,
            input: raw.input ? S(raw.input) : undefined,
            requireInputFor: (raw.requireInputFor ?? []).map((o) => S(o)),
          }),
          options,
        );
        if (raw.saveAs) vars[raw.saveAs] = answer.choice;
        if (raw.inputSaveAs) vars[raw.inputSaveAs] = answer.text;
        log(state, 'info', 'You chose "' + answer.choice + '"');
        break;
      }
      case 'log':
        log(state, raw.level ?? 'info', S(raw.message));
        break;
      default: {
        const unknown = raw as { type?: string };
        throw new Error('Unsupported action type: ' + String(unknown.type));
      }
    }
  } catch (err) {
    if (err instanceof AutomationAbortedError) throw err;
    if (raw.optional) {
      // An optional loop or branch may have stopped part-way through its nested steps.
      dropSkippedSteps(state, countSteps([raw]) - 1, doneBefore, totalBefore);
      log(state, 'warn', 'Optional step ' + raw.type + ' skipped: ' + (err instanceof Error ? err.message : String(err)));
    } else {
      throw err;
    }
  }

  state.done++;
  progress(state);
}

export interface RunResult {
  vars: Record<string, unknown>;
  rows: DataRow[];
}

export async function runScript(
  tabId: number,
  script: Script,
  options: RunOptions = {},
): Promise<RunResult> {
  const state: RunState = {
    vars: { ...(options.vars ?? {}) },
    data: [],
    done: 0,
    total: Math.max(1, countSteps(script)),
    options,
  };
  options.onProgress?.(0, state.total);
  for (const action of script) {
    await execute(tabId, action, state, 0);
  }
  return { vars: state.vars, rows: tableRows(state) };
}

export async function runScriptOnActiveTab(script: Script, options: RunOptions = {}) {
  const tabId = await activeTabId();
  return runScript(tabId, script, options);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const ACTION_TYPES = new Set([
  'click',
  'type',
  'wait',
  'waitFor',
  'clickSelector',
  'typeSelector',
  'waitForSelector',
  'select',
  'uploadFile',
  'navigate',
  'scroll',
  'pressKey',
  'extract',
  'extractAll',
  'setVar',
  'forEach',
  'loop',
  'if',
  'group',
  'ask',
  'log',
]);

/** What a forEach "source" can read from the picked local folder. */
const LOCAL_SOURCES = new Set(['$localFolders', '$localFiles']);

export function validateScript(raw: unknown): { valid: boolean; errors: string[]; script?: Script } {
  const errors: string[] = [];
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { script?: unknown }).script)
      ? ((raw as { script: unknown[] }).script)
      : null;
  if (!list) return { valid: false, errors: ['Script must be a JSON array of actions (or { "script": [...] }).'] };

  const str = (v: unknown) => typeof v === 'string';
  const walk = (items: unknown[], prefix: string) => {
    items.forEach((item, idx) => {
      const loc = prefix + '[' + idx + ']';
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(loc + ': must be an object.');
        return;
      }
      const a = item as Record<string, unknown>;
      if (!str(a.type) || !ACTION_TYPES.has(a.type as string)) {
        const hint =
          a.type === 'httpRequest' || a.type === 'api'
            ? ' FlowPilot only runs in-site DOM actions.'
            : '';
        errors.push(loc + ': invalid or missing "type" (' + String(a.type) + ').' + hint);
        return;
      }
      const need = (field: string, type: 'string' | 'number' = 'string') => {
        if (typeof a[field] !== type) errors.push(loc + ' (' + String(a.type) + '): requires ' + type + ' "' + field + '".');
      };
      switch (a.type) {
        case 'click':
        case 'waitFor':
          need('text');
          break;
        case 'type':
          need('text');
          need('value');
          break;
        case 'wait':
          need('ms', 'number');
          break;
        case 'clickSelector':
        case 'waitForSelector':
        case 'extractAll':
          need('selector');
          break;
        case 'typeSelector':
          need('selector');
          need('value');
          break;
        case 'select':
          need('value');
          if (!str(a.target) && !str(a.selector)) errors.push(loc + ' (select): requires "target" or "selector".');
          break;
        case 'uploadFile':
          if (!str(a.fileVar) && !str(a.file)) errors.push(loc + ' (uploadFile): requires "fileVar" or "file".');
          break;
        case 'navigate':
          need('url');
          break;
        case 'pressKey':
          need('key');
          break;
        case 'extract':
          need('saveAs');
          if (!str(a.selector) && !str(a.text)) errors.push(loc + ' (extract): requires "selector" or "text".');
          break;
        case 'setVar':
          need('name');
          break;
        case 'forEach':
        case 'loop':
          if (!str(a.source) && !str(a.itemsVar) && !Array.isArray(a.items)) {
            errors.push(loc + ' (' + String(a.type) + '): requires "source", "itemsVar", or "items".');
          } else if (str(a.source) && !LOCAL_SOURCES.has(a.source as string)) {
            errors.push(loc + ' (' + String(a.type) + '): "source" must be "$localFolders" or "$localFiles".');
          }
          if (!Array.isArray(a.steps)) errors.push(loc + ' (' + String(a.type) + '): requires array "steps".');
          else walk(a.steps, loc + '.steps');
          break;
        case 'if': {
          const c = a.condition as Record<string, unknown> | undefined;
          if (!c || typeof c !== 'object' || !str(c.var) || !str(c.op)) {
            errors.push(loc + ' (if): requires "condition" with "var" and "op".');
          }
          if (!Array.isArray(a.then)) errors.push(loc + ' (if): requires array "then".');
          else walk(a.then, loc + '.then');
          if (a.else !== undefined) {
            if (!Array.isArray(a.else)) errors.push(loc + ' (if): "else" must be an array.');
            else walk(a.else, loc + '.else');
          }
          break;
        }
        case 'group':
          if (a.name !== undefined && !str(a.name)) errors.push(loc + ' (group): "name" must be text.');
          if (!Array.isArray(a.steps)) errors.push(loc + ' (group): requires array "steps".');
          else walk(a.steps, loc + '.steps');
          break;
        case 'ask':
          need('question');
          for (const list of ['options', 'requireInputFor'] as const) {
            if (a[list] !== undefined && !(Array.isArray(a[list]) && (a[list] as unknown[]).every(str))) {
              errors.push(loc + ' (ask): "' + list + '" must be a list of texts.');
            }
          }
          break;
        case 'log':
          need('message');
          break;
      }
    });
  };
  walk(list, 'script');
  return errors.length ? { valid: false, errors } : { valid: true, errors: [], script: list as Script };
}

export function scriptUsesLocalFolder(script: Script): boolean {
  for (const a of script) {
    if (a.type === 'uploadFile') return true;
    if ((a.type === 'forEach' || a.type === 'loop') && a.source && LOCAL_SOURCES.has(a.source)) return true;
    if ((a.type === 'forEach' || a.type === 'loop' || a.type === 'group') && scriptUsesLocalFolder(a.steps)) return true;
    if (a.type === 'if' && (scriptUsesLocalFolder(a.then) || scriptUsesLocalFolder(a.else ?? []))) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Export helpers
// ---------------------------------------------------------------------------

function triggerDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(filename: string, payload: unknown): void {
  triggerDownload(filename, new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  triggerDownload(filename, new Blob([text], { type: mime }));
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (rows.length === 0) return;
  const headers = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
    return /[",\n\r]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  };
  const lines = [headers.map(escape).join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))];
  triggerDownload(filename, new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
}
