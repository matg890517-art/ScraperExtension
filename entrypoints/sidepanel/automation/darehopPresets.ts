import {
  getStudiosInRange,
  isDroppedGame,
  normalizeTitle,
} from '../data/darehopCatalog';
import {
  createGame,
  getGameDetail,
  getVersionDetail,
  listStudioGames,
  signInStudio,
  submitVersion,
  uploadGameCover,
  uploadGameVersion,
} from './darehopApi';
import { abortableSleep, checkAborted } from './engine';
import { parseDareHopReadme } from './readmeParser';
import type {
  AuditGameRow,
  AuditStudioResult,
  AuditSummary,
  CheckOutcome,
  DareHopAuditorConfig,
  DareHopUploaderConfig,
  LogLevel,
  PauseController,
  UploaderGameResult,
} from './types';

export interface IndexedGameFolder {
  folderName: string;
  normalizedTitle: string;
  handle: FileSystemDirectoryHandle;
  hasReadme: boolean;
  hasCover: boolean;
  zipName?: string;
}

export interface PresetCallbacks<TResult> {
  signal?: AbortSignal;
  pause?: PauseController;
  onLog: (level: LogLevel, message: string) => void;
  onProgress: (done: number, total: number) => void;
  onRateLimit: (secondsRemaining: number, context: string) => void;
  onResult: (result: TResult) => void;
}

export async function indexLocalGameDirectory(
  rootHandle: FileSystemDirectoryHandle,
): Promise<Map<string, IndexedGameFolder>> {
  const index = new Map<string, IndexedGameFolder>();

  const entries = (rootHandle as any).entries() as AsyncIterableIterator<
    [string, FileSystemHandle]
  >;

  for await (const [name, handle] of entries) {
    if (handle.kind !== 'directory') continue;
    const dirHandle = handle as FileSystemDirectoryHandle;
    let hasReadme = false;
    let hasCover = false;
    let zipName: string | undefined;

    const subEntries = (dirHandle as any).entries() as AsyncIterableIterator<
      [string, FileSystemHandle]
    >;
    for await (const [fileName, fileHandle] of subEntries) {
      if (fileHandle.kind !== 'file') continue;
      const lower = fileName.toLowerCase();
      if (lower === 'readme.md') hasReadme = true;
      else if (lower === 'cover.png' || lower === 'cover.jpg' || lower === 'cover.webp') {
        hasCover = true;
      } else if (lower.endsWith('.zip')) {
        if (!zipName || lower.includes('darehop')) {
          zipName = fileName;
        }
      }
    }

    const norm = normalizeTitle(name);
    if (norm) {
      index.set(norm, {
        folderName: name,
        normalizedTitle: norm,
        handle: dirHandle,
        hasReadme,
        hasCover,
        zipName,
      });
    }
  }

  return index;
}

async function readOptionalFile(
  dir: FileSystemDirectoryHandle,
  fileName: string,
): Promise<File | undefined> {
  try {
    const fh = await dir.getFileHandle(fileName);
    return await fh.getFile();
  } catch {
    return undefined;
  }
}

async function findZipFile(
  dir: FileSystemDirectoryHandle,
  preferredName?: string,
): Promise<File | undefined> {
  if (preferredName) {
    const exact = await readOptionalFile(dir, preferredName);
    if (exact) return exact;
  }
  const entries = (dir as any).entries() as AsyncIterableIterator<
    [string, FileSystemHandle]
  >;
  let fallback: FileSystemFileHandle | undefined;
  for await (const [name, handle] of entries) {
    if (handle.kind !== 'file') continue;
    if (name.toLowerCase().endsWith('.zip')) {
      if (name.toLowerCase().includes('darehop')) {
        return await (handle as FileSystemFileHandle).getFile();
      }
      fallback = handle as FileSystemFileHandle;
    }
  }
  return fallback ? await fallback.getFile() : undefined;
}

const SUBMITTED_STATUSES = new Set([
  'in_review',
  'approved',
  'live',
  'published',
  'staged',
]);

export async function runDareHopUploader(
  config: DareHopUploaderConfig,
  folderIndex: Map<string, IndexedGameFolder>,
  callbacks: PresetCallbacks<UploaderGameResult>,
): Promise<UploaderGameResult[]> {
  const { signal, pause, onLog, onProgress, onRateLimit, onResult } = callbacks;
  const hooks = { signal, pause, onLog, onRateLimit };

  const studios = getStudiosInRange(config.startStudio, config.endStudio);
  const plan = studios.map((studio) => ({
    studio,
    games: studio.games.filter((g) => config.includeDropped || !isDroppedGame(g)),
  }));
  const totalGames = plan.reduce((acc, item) => acc + item.games.length, 0);

  let done = 0;
  onProgress(0, totalGames);
  onLog(
    'info',
    `Starting DareHop Bulk Uploader (${config.dryRun ? 'DRY RUN' : 'LIVE'}) — ${studios.length} studios, ${totalGames} games.`,
  );

  const results: UploaderGameResult[] = [];

  for (const { studio, games } of plan) {
    if (games.length === 0) continue;
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);

    let existingByNorm = new Map<string, any>();

    if (!config.dryRun) {
      onLog('info', `[#${studio.index}] Signing in as ${studio.studioName} (${studio.email})...`);
      const loginRes = await signInStudio(studio.email, config.password, hooks);
      if (!loginRes.ok) {
        const msg = `Login failed (HTTP ${loginRes.status})`;
        onLog('error', `[#${studio.index}] ${studio.studioName}: ${msg}`);
        for (const gameTitle of games) {
          const r: UploaderGameResult = {
            studioIndex: studio.index,
            studioName: studio.studioName,
            email: studio.email,
            gameTitle,
            outcome: 'failed',
            elapsedMs: loginRes.ms,
            note: msg,
          };
          results.push(r);
          onResult(r);
          done++;
          onProgress(done, totalGames);
        }
        continue;
      }

      const listed = await listStudioGames(hooks);
      if (listed.ok) {
        for (const item of listed.items) {
          existingByNorm.set(normalizeTitle(item.title ?? ''), item);
        }
      } else {
        onLog('warn', `[#${studio.index}] Could not list existing games (HTTP ${listed.status}).`);
      }
    }

    for (const gameTitle of games) {
      if (pause) await pause.waitIfPaused(signal);
      checkAborted(signal);
      const t0 = performance.now();
      const norm = normalizeTitle(gameTitle);
      const matched = folderIndex.get(norm);

      if (!matched) {
        const r: UploaderGameResult = {
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          gameTitle,
          outcome: 'failed',
          elapsedMs: Math.round(performance.now() - t0),
          note: 'Local game subfolder not found in selected directory.',
        };
        onLog('error', `[#${studio.index}] ${gameTitle}: local folder missing.`);
        results.push(r);
        onResult(r);
        done++;
        onProgress(done, totalGames);
        continue;
      }

      const readmeFile = await readOptionalFile(matched.handle, 'README.md');
      const readmeText = readmeFile ? await readmeFile.text() : undefined;
      const meta = parseDareHopReadme(readmeText, gameTitle);
      const zipFile = await findZipFile(matched.handle, meta.zipFileName);
      const coverFile = config.uploadCover
        ? (await readOptionalFile(matched.handle, 'cover.png')) ??
          (await readOptionalFile(matched.handle, 'cover.jpg'))
        : undefined;

      if (!zipFile) {
        const r: UploaderGameResult = {
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          gameTitle,
          folderName: matched.folderName,
          outcome: 'failed',
          elapsedMs: Math.round(performance.now() - t0),
          note: 'Build .zip file missing in game subfolder.',
        };
        onLog('error', `[#${studio.index}] ${gameTitle}: build zip missing.`);
        results.push(r);
        onResult(r);
        done++;
        onProgress(done, totalGames);
        continue;
      }

      if (config.dryRun) {
        const r: UploaderGameResult = {
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          gameTitle,
          folderName: matched.folderName,
          outcome: 'dry_run',
          elapsedMs: Math.round(performance.now() - t0),
          note: `Ready: ${zipFile.name} (${(zipFile.size / 1024 / 1024).toFixed(2)} MB)${coverFile ? ', cover.png' : ''}, cat=${meta.category}`,
        };
        onLog('success', `[DRY] ${studio.studioName} / ${gameTitle} — ${r.note}`);
        results.push(r);
        onResult(r);
        done++;
        onProgress(done, totalGames);
        continue;
      }

      try {
        const existing = existingByNorm.get(norm);
        const latestStatus = String(existing?.latest_status ?? '').toLowerCase();
        const gameStatus = String(existing?.status ?? '').toLowerCase();

        if (
          existing &&
          config.skipAlreadySubmitted &&
          (SUBMITTED_STATUSES.has(latestStatus) || SUBMITTED_STATUSES.has(gameStatus))
        ) {
          const r: UploaderGameResult = {
            studioIndex: studio.index,
            studioName: studio.studioName,
            email: studio.email,
            gameTitle,
            folderName: matched.folderName,
            outcome: 'skipped',
            gameId: existing.id,
            versionId: existing.latest_version_id,
            versionStatus: existing.latest_status || existing.status,
            elapsedMs: Math.round(performance.now() - t0),
            note: `Already submitted (${existing.latest_status || existing.status})`,
          };
          onLog('warn', `[#${studio.index}] Skipped ${gameTitle} (${r.note})`);
          results.push(r);
          onResult(r);
          done++;
          onProgress(done, totalGames);
          continue;
        }

        let gameId: string | undefined = existing?.id;

        if (!gameId) {
          const payload: Record<string, unknown> = {
            title: meta.title,
            shortDescription: meta.shortDescription,
            description: config.fullMetadata ? meta.description : '',
            controls: config.fullMetadata ? meta.controls : '',
            category: meta.category,
            extraCategories: config.fullMetadata ? meta.extraCategories : [],
            tags: config.fullMetadata ? meta.tags : [],
            orientation: config.fullMetadata ? meta.orientation : 'landscape',
            devices: config.fullMetadata ? meta.devices : ['desktop', 'mobile'],
            languages: meta.languages,
            ageRating: config.fullMetadata ? meta.ageRating : 'everyone',
            sdkVersion: meta.sdkVersion,
            coverHue: meta.coverHue,
          };

          const created = await createGame(payload, hooks);
          if (!created.ok || !created.body?.id) {
            throw new Error(`Create game failed (HTTP ${created.status})`);
          }
          gameId = String(created.body.id);
          onLog('info', `Created game "${meta.title}" (${gameId})`);
        } else {
          onLog('info', `Reusing existing draft game "${gameTitle}" (${gameId})`);
        }

        if (config.uploadCover && coverFile && gameId) {
          const cv = await uploadGameCover(gameId, coverFile, hooks);
          if (!cv.ok) {
            onLog('warn', `Cover upload warning for "${gameTitle}" (HTTP ${cv.status})`);
          }
        }

        const up = await uploadGameVersion(gameId, meta.version || '1.1.0', zipFile, hooks);
        if (!up.ok || !up.body?.version?.id) {
          throw new Error(`Build upload failed (HTTP ${up.status})`);
        }
        const versionId = String(up.body.version.id);
        onLog('info', `Uploaded ${zipFile.name} -> version ${versionId}; waiting for checks...`);

        const pollStart = Date.now();
        let versionStatus = String(up.body.version.status ?? 'checking');
        let previewUrl: string | undefined;

        while (versionStatus === 'checking' && Date.now() - pollStart < 180_000) {
          await abortableSleep(1500, signal, pause);
          const vRes = await getVersionDetail(versionId, hooks);
          if (vRes.ok && vRes.body?.version) {
            versionStatus = String(vRes.body.version.status ?? versionStatus);
            previewUrl = vRes.body.previewUrl || previewUrl;
          }
        }

        if (versionStatus !== 'ready') {
          throw new Error(`Version ended with status "${versionStatus}" (expected ready)`);
        }

        const sub = await submitVersion(versionId, 'staged', hooks);
        if (!sub.ok) {
          throw new Error(`Submit failed (HTTP ${sub.status})`);
        }

        const finalV = await getVersionDetail(versionId, hooks);
        const finalStatus = finalV.body?.version?.status ?? 'in_review';
        previewUrl = finalV.body?.previewUrl || previewUrl;

        const r: UploaderGameResult = {
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          gameTitle,
          folderName: matched.folderName,
          outcome: 'uploaded',
          gameId,
          versionId,
          versionStatus: finalStatus,
          previewUrl,
          elapsedMs: Math.round(performance.now() - t0),
          note: `Submitted (${finalStatus})`,
        };
        onLog('success', `[#${studio.index}] Uploaded & submitted ${gameTitle} in ${(r.elapsedMs / 1000).toFixed(1)}s`);
        results.push(r);
        onResult(r);
      } catch (err) {
        if (err instanceof Error && err.name === 'AutomationAbortedError') {
          throw err;
        }
        const msg = err instanceof Error ? err.message : String(err);
        const r: UploaderGameResult = {
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          gameTitle,
          folderName: matched.folderName,
          outcome: 'failed',
          elapsedMs: Math.round(performance.now() - t0),
          note: msg,
        };
        onLog('error', `[#${studio.index}] ${gameTitle} failed: ${msg}`);
        results.push(r);
        onResult(r);
      }

      done++;
      onProgress(done, totalGames);
    }
  }

  return results;
}

function summarizeChecks(checks: any): {
  result: CheckOutcome;
  pass: number;
  warn: number;
  fail: number;
  details: string;
} {
  if (!Array.isArray(checks)) {
    return { result: 'unknown', pass: 0, warn: 0, fail: 0, details: '' };
  }
  if (checks.length === 0) {
    return { result: 'no_checks', pass: 0, warn: 0, fail: 0, details: '' };
  }
  const fails = checks.filter((c) => ['fail', 'error', 'failed'].includes(c?.status));
  const warns = checks.filter((c) => ['warn', 'warning'].includes(c?.status));
  const pass = checks.filter((c) => c?.status === 'pass').length;
  const result: CheckOutcome =
    fails.length > 0 ? 'failed' : warns.length > 0 ? 'warnings' : 'clean';
  const details = [...fails, ...warns]
    .map((c) => `[${c.status}] ${c.key}: ${c.summary}`)
    .join('; ');
  return { result, pass, warn: warns.length, fail: fails.length, details };
}

export function computeAuditSummary(
  studios: AuditStudioResult[],
  rows: AuditGameRow[],
): AuditSummary {
  const activeRows = rows.filter((r) => !r.dropped);
  const uploadedRows = rows.filter((r) => r.uploaded);

  return {
    studiosTotal: studios.length,
    studiosChecked: studios.filter((s) => s.authOk).length,
    studiosFailed: studios.filter((s) => !s.authOk).length,
    expectedActive: activeRows.length,
    uploadedActive: activeRows.filter((r) => r.uploaded).length,
    inReview: uploadedRows.filter((r) => r.latestVersionStatus === 'in_review').length,
    draftOrNoBuild: uploadedRows.filter(
      (r) =>
        !r.latestVersionId ||
        r.latestVersionStatus === 'draft' ||
        r.gameStatus === 'draft',
    ).length,
    missingCovers: uploadedRows.filter((r) => !r.hasCover).length,
    checksClean: uploadedRows.filter((r) => r.checkResult === 'clean').length,
    checksWarnings: uploadedRows.filter((r) => r.checkResult === 'warnings').length,
    checksFailed: uploadedRows.filter((r) => r.checkResult === 'failed').length,
  };
}

export async function runDareHopAuditor(
  config: DareHopAuditorConfig,
  callbacks: {
    signal?: AbortSignal;
    pause?: PauseController;
    onLog: (level: LogLevel, message: string) => void;
    onProgress: (done: number, total: number) => void;
    onRateLimit: (secondsRemaining: number, context: string) => void;
    onStudioResult: (studio: AuditStudioResult, rows: AuditGameRow[]) => void;
  },
): Promise<{ studios: AuditStudioResult[]; rows: AuditGameRow[] }> {
  const { signal, pause, onLog, onProgress, onRateLimit, onStudioResult } = callbacks;
  const hooks = { signal, pause, onLog, onRateLimit };

  const targetStudios = getStudiosInRange(config.startStudio, config.endStudio);
  const allStudioResults: AuditStudioResult[] = [];
  const allRows: AuditGameRow[] = [];

  onProgress(0, targetStudios.length);
  onLog(
    'info',
    `Starting DareHop Ops Status Reviewer for studios #${config.startStudio}–#${config.endStudio} (${targetStudios.length} studios).`,
  );

  for (let idx = 0; idx < targetStudios.length; idx++) {
    const studio = targetStudios[idx];
    if (!studio) continue;
    if (pause) await pause.waitIfPaused(signal);
    checkAborted(signal);

    onLog('info', `[#${studio.index}] Auditing ${studio.studioName} (${studio.email})...`);

    const loginRes = await signInStudio(studio.email, config.password, hooks);
    if (!loginRes.ok) {
      const errMsg = `Login failed (HTTP ${loginRes.status})`;
      const stRes: AuditStudioResult = {
        studioIndex: studio.index,
        studioName: studio.studioName,
        email: studio.email,
        authOk: false,
        error: errMsg,
        gameCount: 0,
      };
      const rows: AuditGameRow[] = studio.games
        .filter((g) => config.includeDropped || !isDroppedGame(g))
        .map((title) => ({
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          expectedTitle: title,
          dropped: isDroppedGame(title),
          uploaded: false,
          hasCover: false,
          checkResult: 'unknown',
          checkPass: 0,
          checkWarn: 0,
          checkFail: 0,
          error: errMsg,
        }));
      allStudioResults.push(stRes);
      allRows.push(...rows);
      onStudioResult(stRes, rows);
      onLog('error', `[#${studio.index}] ${studio.studioName}: ${errMsg}`);
      onProgress(idx + 1, targetStudios.length);
      continue;
    }

    const listed = await listStudioGames(hooks);
    if (!listed.ok) {
      const errMsg = `GET /dev/games failed (HTTP ${listed.status})`;
      const stRes: AuditStudioResult = {
        studioIndex: studio.index,
        studioName: studio.studioName,
        email: studio.email,
        authOk: false,
        error: errMsg,
        gameCount: 0,
      };
      allStudioResults.push(stRes);
      onStudioResult(stRes, []);
      onLog('error', `[#${studio.index}] ${studio.studioName}: ${errMsg}`);
      onProgress(idx + 1, targetStudios.length);
      continue;
    }

    const remoteByNorm = new Map<string, any>();
    for (const item of listed.items) {
      const detail = await getGameDetail(item.id, hooks);
      const gm = detail.ok && detail.body?.game ? detail.body.game : item;
      const versions: any[] =
        detail.ok && Array.isArray(detail.body?.versions)
          ? detail.body.versions
          : [];

      let latest: any = null;
      if (versions.length > 0) {
        latest = [...versions].sort((a, b) =>
          String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
        )[versions.length - 1];
      } else if (item.latest_version_id) {
        latest = {
          id: item.latest_version_id,
          version: item.latest_version,
          status: item.latest_status,
        };
      }

      let checksInfo = {
        result: (latest ? 'unknown' : 'no_version') as CheckOutcome,
        pass: 0,
        warn: 0,
        fail: 0,
        details: '',
      };
      let previewUrl: string | undefined;

      if (latest?.id) {
        const vDetail = await getVersionDetail(latest.id, hooks);
        if (vDetail.ok && vDetail.body) {
          if (vDetail.body.version?.status) {
            latest.status = vDetail.body.version.status;
          }
          previewUrl = vDetail.body.previewUrl;
          checksInfo = summarizeChecks(vDetail.body.checks);
        }
      }

      remoteByNorm.set(normalizeTitle(gm.title ?? item.title ?? ''), {
        id: item.id,
        slug: gm.slug ?? item.slug,
        title: gm.title ?? item.title,
        gameStatus: gm.status ?? item.status,
        hasCover: Boolean(gm.cover_image || item.cover_image) && !item.no_cover,
        latestVersionId: latest?.id,
        latestVersion: latest?.version,
        latestVersionStatus: latest?.status ?? item.latest_status,
        checksInfo,
        previewUrl,
      });
    }

    const studioRows: AuditGameRow[] = [];
    const seenNorms = new Set<string>();

    for (const expectedTitle of studio.games) {
      const dropped = isDroppedGame(expectedTitle);
      if (dropped && !config.includeDropped) continue;
      const norm = normalizeTitle(expectedTitle);
      seenNorms.add(norm);
      const remote = remoteByNorm.get(norm);

      if (remote) {
        studioRows.push({
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          expectedTitle,
          dropped,
          uploaded: true,
          gameId: remote.id,
          gameSlug: remote.slug,
          gameStatus: remote.gameStatus,
          latestVersionId: remote.latestVersionId,
          latestVersion: remote.latestVersion,
          latestVersionStatus: remote.latestVersionStatus,
          hasCover: remote.hasCover,
          checkResult: remote.checksInfo.result,
          checkPass: remote.checksInfo.pass,
          checkWarn: remote.checksInfo.warn,
          checkFail: remote.checksInfo.fail,
          checkDetails: remote.checksInfo.details,
          previewUrl: remote.previewUrl,
        });
      } else {
        studioRows.push({
          studioIndex: studio.index,
          studioName: studio.studioName,
          email: studio.email,
          expectedTitle,
          dropped,
          uploaded: false,
          hasCover: false,
          checkResult: 'no_version',
          checkPass: 0,
          checkWarn: 0,
          checkFail: 0,
        });
      }
    }

    // Include any unexpected extra games found on the account
    for (const [norm, remote] of remoteByNorm.entries()) {
      if (seenNorms.has(norm)) continue;
      studioRows.push({
        studioIndex: studio.index,
        studioName: studio.studioName,
        email: studio.email,
        expectedTitle: `${remote.title} (extra)`,
        dropped: false,
        uploaded: true,
        gameId: remote.id,
        gameSlug: remote.slug,
        gameStatus: remote.gameStatus,
        latestVersionId: remote.latestVersionId,
        latestVersion: remote.latestVersion,
        latestVersionStatus: remote.latestVersionStatus,
        hasCover: remote.hasCover,
        checkResult: remote.checksInfo.result,
        checkPass: remote.checksInfo.pass,
        checkWarn: remote.checksInfo.warn,
        checkFail: remote.checksInfo.fail,
        checkDetails: remote.checksInfo.details,
        previewUrl: remote.previewUrl,
      });
    }

    const stRes: AuditStudioResult = {
      studioIndex: studio.index,
      studioName: studio.studioName,
      email: studio.email,
      authOk: true,
      gameCount: listed.items.length,
    };
    allStudioResults.push(stRes);
    allRows.push(...studioRows);
    onStudioResult(stRes, studioRows);

    const uploadedCount = studioRows.filter((r) => r.uploaded).length;
    onLog(
      'success',
      `[#${studio.index}] ${studio.studioName}: ${uploadedCount}/${studioRows.length} games uploaded`,
    );
    onProgress(idx + 1, targetStudios.length);
  }

  return { studios: allStudioResults, rows: allRows };
}

export function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(
  filename: string,
  rows: Array<Record<string, unknown>>,
): void {
  if (rows.length === 0) return;
  const headers = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return /[",\n\r]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  };
  const lines = [
    headers.map(escape).join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
