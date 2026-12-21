import { abortableSleep, checkAborted } from './engine';
import type { LogLevel, PauseController } from './types';

export const DAREHOP_API_BASE = 'https://dev.darehop.com/api';

export interface ApiHooks {
  signal?: AbortSignal;
  pause?: PauseController;
  onLog?: (level: LogLevel, message: string) => void;
  onRateLimit?: (secondsRemaining: number, context: string) => void;
}

export interface ApiResponse<T = any> {
  status: number;
  ok: boolean;
  body: T;
  ms: number;
}

function parseRetryAfter(res: Response): number {
  const raw = res.headers.get('retry-after');
  const parsed = raw ? Number(raw) : NaN;
  const base = Number.isFinite(parsed) ? parsed : 30;
  return Math.min(Math.max(Math.ceil(base), 5), 120) + 1;
}

async function requestWithRetry<T = any>(
  method: string,
  path: string,
  init: {
    json?: unknown;
    formData?: FormData;
    maxRetries?: number;
    contextLabel?: string;
  },
  hooks?: ApiHooks,
): Promise<ApiResponse<T>> {
  const maxRetries = init.maxRetries ?? 8;
  const url = `${DAREHOP_API_BASE}${path}`;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (hooks?.pause) await hooks.pause.waitIfPaused(hooks.signal);
    checkAborted(hooks?.signal);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    let body: BodyInit | undefined;
    if (init.formData) {
      body = init.formData;
    } else if (init.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.json);
    }

    const t0 = performance.now();
    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'include',
      signal: hooks?.signal,
    });
    const ms = Math.round(performance.now() - t0);

    if (res.status === 429 && attempt < maxRetries) {
      const waitSec = parseRetryAfter(res);
      const label = init.contextLabel || path;
      hooks?.onLog?.(
        'warn',
        `Rate limited (429) on ${label} — waiting ${waitSec}s (retry ${attempt + 1}/${maxRetries})`,
      );
      for (let s = waitSec; s > 0; s--) {
        hooks?.onRateLimit?.(s, label);
        await abortableSleep(1000, hooks?.signal, hooks?.pause);
      }
      hooks?.onRateLimit?.(0, '');
      continue;
    }

    const ct = res.headers.get('content-type') ?? '';
    let parsed: any = null;
    if (ct.includes('application/json')) {
      parsed = await res.json().catch(() => null);
    } else {
      const txt = await res.text().catch(() => '');
      try {
        parsed = txt ? JSON.parse(txt) : null;
      } catch {
        parsed = txt.slice(0, 400);
      }
    }

    return {
      status: res.status,
      ok: res.ok,
      body: parsed as T,
      ms,
    };
  }

  return {
    status: 429,
    ok: false,
    body: { error: 'Rate limit persisted after maximum retries' } as any,
    ms: 0,
  };
}

export async function signInStudio(
  email: string,
  password: string,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  return requestWithRetry(
    'POST',
    '/auth/sign-in/email',
    {
      json: { email, password },
      maxRetries: 10,
      contextLabel: `sign-in (${email})`,
    },
    hooks,
  );
}

export async function listStudioGames(
  hooks?: ApiHooks,
): Promise<{ ok: boolean; status: number; items: any[] }> {
  const items: any[] = [];
  let cursor: string | undefined;

  while (true) {
    const path = cursor
      ? `/dev/games?limit=100&cursor=${encodeURIComponent(cursor)}`
      : '/dev/games?limit=100';
    const res = await requestWithRetry('GET', path, { contextLabel: 'list games' }, hooks);
    if (!res.ok || !res.body || typeof res.body !== 'object') {
      return { ok: false, status: res.status, items };
    }
    if (Array.isArray(res.body.items)) {
      items.push(...res.body.items);
    }
    cursor = res.body.nextCursor || undefined;
    if (!cursor) break;
  }

  return { ok: true, status: 200, items };
}

export async function getGameDetail(
  gameId: string,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  return requestWithRetry(
    'GET',
    `/dev/games/${encodeURIComponent(gameId)}`,
    { contextLabel: `game ${gameId}` },
    hooks,
  );
}

export async function createGame(
  payload: Record<string, unknown>,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  return requestWithRetry(
    'POST',
    '/dev/games',
    { json: payload, contextLabel: `create "${String(payload.title ?? '')}"` },
    hooks,
  );
}

export async function uploadGameCover(
  gameId: string,
  coverFile: File,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  const fd = new FormData();
  fd.append('cover', coverFile, coverFile.name || 'cover.png');
  return requestWithRetry(
    'POST',
    `/dev/games/${encodeURIComponent(gameId)}/cover`,
    { formData: fd, contextLabel: 'upload cover' },
    hooks,
  );
}

export async function uploadGameVersion(
  gameId: string,
  version: string,
  zipFile: File,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  const fd = new FormData();
  fd.append('version', version);
  fd.append('build', zipFile, zipFile.name);
  return requestWithRetry(
    'POST',
    `/dev/games/${encodeURIComponent(gameId)}/versions`,
    { formData: fd, contextLabel: `upload build ${zipFile.name}` },
    hooks,
  );
}

export async function getVersionDetail(
  versionId: string,
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  return requestWithRetry(
    'GET',
    `/dev/versions/${encodeURIComponent(versionId)}`,
    { contextLabel: `version ${versionId}` },
    hooks,
  );
}

export async function submitVersion(
  versionId: string,
  releaseMode: 'staged' | 'immediate' = 'staged',
  hooks?: ApiHooks,
): Promise<ApiResponse> {
  return requestWithRetry(
    'POST',
    `/dev/versions/${encodeURIComponent(versionId)}/submit`,
    { json: { releaseMode }, contextLabel: `submit version ${versionId}` },
    hooks,
  );
}
