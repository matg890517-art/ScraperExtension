import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import KeyboardRoundedIcon from '@mui/icons-material/KeyboardRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import FileUploadRoundedIcon from '@mui/icons-material/FileUploadRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import FolderOpenRoundedIcon from '@mui/icons-material/FolderOpenRounded';
import { browser } from 'wxt/browser';

import {
  AutomationAbortedError,
  createPauseController,
  downloadJson,
  runScript,
  scriptUsesLocalFolder,
  validateScript,
} from './automation/engine';
import { findFileInFolder, indexLocalFolder, localFileItems, localFolderItems, type LocalFolderItem } from './automation/localFolders';
import type { Action, AskAnswer, AskRequest, DataRow, LogEntry, LogLevel, SavedScript } from './automation/types';
import { defaultScriptFor, DEFAULT_ORDER } from './presets/defaultScripts';
import { createScriptRecord, loadScripts, saveScripts } from './storage/scriptsStorage';
import AskCard from './components/AskCard';
import ScriptEditor from './components/ScriptEditor';
import ExtractedDataPanel from './components/ExtractedDataPanel';
import LiveLogPanel from './components/LiveLogPanel';
import HotkeysDialog from './components/HotkeysDialog';
import GuideDialog from './components/GuideDialog';
import {
  COMMAND_MESSAGE,
  PENDING_COMMAND_KEY,
  PENDING_COMMAND_MAX_AGE_MS,
  type PendingCommand,
} from '../../utils/commands';

type Status = 'Ready' | 'Running' | 'Paused' | 'Completed' | 'Stopped' | 'Failed';

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function plural(count: number, word: string): string {
  return count + ' ' + word + (count === 1 ? '' : 's');
}

function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

export default function App() {
  const [scripts, setScripts] = useState<SavedScript[]>([]);
  const [activeId, setActiveId] = useState('');
  const [tab, setTab] = useState(0);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<Status>('Ready');
  /** The question an "ask" step is waiting on, with the way to answer it. */
  const [question, setQuestion] = useState<{ id: number; request: AskRequest; answer: (a: AskAnswer) => void } | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [elapsedMs, setElapsedMs] = useState(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [rows, setRows] = useState<DataRow[]>([]);
  const [activeAction, setActiveAction] = useState<Action | null>(null);

  const [folderName, setFolderName] = useState('');
  const foldersRef = useRef<LocalFolderItem[]>([]);
  const [folderSummary, setFolderSummary] = useState({ folders: 0, files: 0 });

  const abortRef = useRef<AbortController | null>(null);
  const pauseRef = useRef<ReturnType<typeof createPauseController> | null>(null);
  const startRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const active = scripts.find((s) => s.id === activeId) ?? scripts[0];
  const needsFolder = useMemo(() => (active ? scriptUsesLocalFolder(active.script) : false), [active]);

  const appendLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => {
      const next = [...prev, { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), ts: Date.now(), level, message }];
      return next.length > 800 ? next.slice(-800) : next;
    });
  }, []);

  useEffect(() => {
    loadScripts().then((list) => {
      setScripts(list);
      if (list[0]) setActiveId(list[0].id);
    });
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsedMs(Date.now() - startRef.current), 500);
    return () => clearInterval(id);
  }, [running]);

  const persist = useCallback((next: SavedScript[]) => {
    setScripts(next);
    void saveScripts(next);
  }, []);

  const updateActiveScript = useCallback(
    (script: Action[]) => {
      setScripts((prev) => {
        const next = prev.map((s) => (s.id === activeId ? { ...s, script, edited: true, updatedAt: Date.now() } : s));
        void saveScripts(next);
        return next;
      });
    },
    [activeId],
  );

  const renameActive = (name: string) => {
    persist(scripts.map((s) => (s.id === activeId ? { ...s, name } : s)));
  };

  const addScript = (name: string, script: Action[]) => {
    const rec = createScriptRecord(name, script);
    persist([...scripts, rec]);
    setActiveId(rec.id);
    setTab(0);
  };

  const duplicateActive = () => {
    if (!active) return;
    addScript(active.name + ' (Copy)', structuredClone(active.script));
  };

  const deleteActive = () => {
    if (!active || defaultScriptFor(active.id)) return;
    const next = scripts.filter((s) => s.id !== active.id);
    persist(next);
    if (next[0]) setActiveId(next[0].id);
  };

  const resetDefault = () => {
    if (!active) return;
    const def = defaultScriptFor(active.id);
    if (!def) return;
    persist(scripts.map((s) => (s.id === active.id ? { ...def, updatedAt: Date.now() } : s)));
    appendLog('info', 'Reset "' + def.name + '" to the built-in default.');
  };

  const exportActiveJson = () => {
    if (!active) return;
    downloadJson(active.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json', {
      name: active.name,
      description: active.description,
      script: active.script,
    });
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const check = validateScript(parsed);
      if (!check.valid || !check.script) {
        setError('Import failed: ' + check.errors.slice(0, 3).join(' '));
        return;
      }
      const name = typeof parsed?.name === 'string' && parsed.name.trim() ? parsed.name.trim() : file.name.replace(/\.json$/i, '');
      addScript(name, check.script);
      setError('');
    } catch (err) {
      setError('Import failed: ' + (err instanceof Error ? err.message : 'invalid JSON'));
    }
  };

  const pickFolder = async () => {
    try {
      const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
      if (!picker) {
        setError('This browser does not support the folder picker (showDirectoryPicker).');
        return;
      }
      const handle = await picker({ mode: 'read' });
      const folders = await indexLocalFolder(handle);
      foldersRef.current = folders;
      setFolderName(handle.name);
      const summary = { folders: localFolderItems(folders).length, files: localFileItems(folders).length };
      setFolderSummary(summary);
      setError('');
      appendLog(
        summary.files > 0 ? 'success' : 'warn',
        'Indexed ' + plural(summary.folders, 'folder') + ' and ' + plural(summary.files, 'file') + ' from "' + handle.name + '".',
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Could not open the folder.');
    }
  };

  const exportData = useCallback(() => {
    if (rows.length > 0) {
      downloadJson('flowpilot-data-' + stamp() + '.json', rows);
      appendLog('info', 'Exported extracted data as JSON.');
    } else {
      downloadJson('flowpilot-logs-' + stamp() + '.json', logs);
      appendLog('info', 'Exported logs JSON.');
    }
  }, [rows, logs, appendLog]);

  const handleStop = useCallback(() => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    pauseRef.current?.resume();
    setPaused(false);
    appendLog('warn', 'Stop requested.');
  }, [appendLog]);

  const handleTogglePause = useCallback(() => {
    const pc = pauseRef.current;
    if (!pc) return;
    if (pc.isPaused()) {
      pc.resume();
      setPaused(false);
      setStatus('Running');
      appendLog('info', 'Resumed.');
    } else {
      pc.pause();
      setPaused(true);
      setStatus('Paused');
      appendLog('warn', 'Paused.');
    }
  }, [appendLog]);

  const handleRun = useCallback(async () => {
    if (abortRef.current || !active) return;
    const check = validateScript(active.script);
    if (!check.valid) {
      setError('Script is invalid: ' + check.errors.slice(0, 2).join(' '));
      return;
    }
    if (active.script.length === 0) {
      setError('This script is empty.');
      return;
    }
    if (scriptUsesLocalFolder(active.script) && foldersRef.current.length === 0) {
      setError('This script uses the local folder. Click "Pick Local Folder" first.');
      return;
    }
    const [tabInfo] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabInfo?.id == null) {
      setError('No active browser tab found.');
      return;
    }

    const ac = new AbortController();
    const pc = createPauseController();
    abortRef.current = ac;
    pauseRef.current = pc;
    startRef.current = Date.now();
    setRunning(true);
    setPaused(false);
    setStatus('Running');
    setError('');
    setElapsedMs(0);
    setRows([]);
    setProgress({ done: 0, total: 0 });
    appendLog('info', 'Running "' + active.name + '" on ' + (tabInfo.url ?? 'the active tab'));

    try {
      await runScript(tabInfo.id, active.script, {
        signal: ac.signal,
        pause: pc,
        onLog: appendLog,
        onProgress: (done, total) => setProgress({ done, total }),
        onStep: (action) => setActiveAction(action),
        onData: (allRows) => setRows(allRows),
        getLocalFolders: async () => localFolderItems(foldersRef.current),
        getLocalFiles: async () => localFileItems(foldersRef.current),
        ask: (request) => new Promise<AskAnswer>((resolve) => setQuestion({ id: Date.now(), request, answer: resolve })),
        resolveFile: async (fileVar, fileName, folder, vars) => {
          if (fileVar) {
            const v = fileVar.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), vars);
            if (v instanceof File) return v;
          }
          if (fileName) {
            const folderNameResolved = folder ?? String((vars.item as { folderName?: unknown } | undefined)?.folderName ?? '');
            return findFileInFolder(foldersRef.current, folderNameResolved, fileName);
          }
          return null;
        },
      });
      setStatus('Completed');
      appendLog('success', 'Completed "' + active.name + '".');
    } catch (err) {
      if (err instanceof AutomationAbortedError || (err instanceof DOMException && err.name === 'AbortError')) {
        setStatus('Stopped');
        appendLog('warn', 'Run stopped.');
      } else {
        const msg = err instanceof Error ? err.message : 'Script failed.';
        setStatus('Failed');
        setError(msg);
        appendLog('error', msg);
      }
    } finally {
      setRunning(false);
      setPaused(false);
      setQuestion(null);
      setActiveAction(null);
      setElapsedMs(Date.now() - startRef.current);
      abortRef.current = null;
      pauseRef.current = null;
    }
  }, [active, appendLog]);

  const handlers = useRef({ handleRun, handleTogglePause, handleStop, exportData, scripts });
  handlers.current = { handleRun, handleTogglePause, handleStop, exportData, scripts };

  /** Alt+1..4 pick the built-in presets in their order; Alt+5 picks the first script of your own. */
  const selectBySlot = useCallback((slot: number) => {
    const list = handlers.current.scripts;
    const presetId = DEFAULT_ORDER[slot - 1];
    const target = presetId ? list.find((s) => s.id === presetId) : list.find((s) => !defaultScriptFor(s.id));
    if (target) {
      setActiveId(target.id);
      setTab(0);
    }
  }, []);

  useEffect(() => {
    const listener = (message: unknown) => {
      if (!message || typeof message !== 'object' || (message as { type?: string }).type !== COMMAND_MESSAGE) return;
      const cmd = (message as { command?: string }).command;
      if (cmd === 'run-active-preset') void handlers.current.handleRun();
      else if (cmd === 'toggle-pause') handlers.current.handleTogglePause();
      else if (cmd === 'stop-run') handlers.current.handleStop();
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  // The global Run hotkey can arrive while this panel is still closed. The background
  // worker then leaves the request in session storage; pick it up once scripts are loaded.
  const scriptsLoaded = scripts.length > 0;
  const takingPendingRef = useRef(false);
  useEffect(() => {
    if (!scriptsLoaded) return;
    const takePending = async () => {
      if (takingPendingRef.current) return;
      takingPendingRef.current = true;
      try {
        const data = await browser.storage.session.get(PENDING_COMMAND_KEY);
        const pending = data[PENDING_COMMAND_KEY] as PendingCommand | undefined;
        if (!pending) return;
        await browser.storage.session.remove(PENDING_COMMAND_KEY);
        const fresh = Date.now() - Number(pending.at ?? 0) < PENDING_COMMAND_MAX_AGE_MS;
        if (fresh && pending.command === 'run-active-preset') void handlers.current.handleRun();
      } catch {
        // Session storage is unavailable; the Run button still works.
      } finally {
        takingPendingRef.current = false;
      }
    };
    void takePending();
    const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'session' && changes[PENDING_COMMAND_KEY]?.newValue) void takePending();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [scriptsLoaded]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const editable = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable),
      );
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void handlers.current.handleRun();
        return;
      }
      if (e.key === 'Escape' && abortRef.current) {
        e.preventDefault();
        handlers.current.handleStop();
        return;
      }
      if (editable) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'p') {
          e.preventDefault();
          handlers.current.handleTogglePause();
        } else if (key === 's') {
          e.preventDefault();
          handlers.current.handleStop();
        } else if (key >= '1' && key <= '5' && key.length === 1) {
          e.preventDefault();
          selectBySlot(Number(key));
        } else if (key === 'e') {
          e.preventDefault();
          handlers.current.exportData();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectBySlot]);

  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  const builtIn = active ? defaultScriptFor(active.id) : undefined;
  const isDefault = Boolean(builtIn);
  /** This copy of a preset started from older built-in steps than the extension has now. */
  const presetOutdated = Boolean(active && builtIn && active.revision !== builtIn.revision);

  return (
    <Stack sx={{ minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 1.5, py: 1.1 }}>
        <Stack
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 32,
            borderRadius: 1.25,
            color: 'primary.contrastText',
            background: (t) => 'linear-gradient(135deg, ' + t.palette.primary.main + ', ' + t.palette.primary.dark + ')',
          }}
        >
          <AutoAwesomeRoundedIcon sx={{ fontSize: 18 }} />
        </Stack>
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography variant="subtitle2" sx={{ lineHeight: 1.2 }} noWrap>
            FlowPilot
          </Typography>
          <Typography variant="hint" color="text.secondary" noWrap>
            {elapsedMs > 0 ? 'Elapsed ' + formatElapsed(elapsedMs) : 'In-site JSON automation'}
          </Typography>
        </Stack>
        <Chip
          size="small"
          label={question ? 'Your turn' : status}
          variant="outlined"
          color={question ? 'warning' : status === 'Completed' ? 'success' : status === 'Failed' ? 'error' : status === 'Paused' || status === 'Stopped' ? 'warning' : running ? 'info' : 'default'}
        />
        <Tooltip title="Guide">
          <IconButton size="small" onClick={() => setGuideOpen(true)} aria-label="Open the guide">
            <MenuBookRoundedIcon sx={{ fontSize: 19 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title="Keyboard shortcuts">
          <IconButton size="small" onClick={() => setHotkeysOpen(true)} aria-label="Keyboard shortcuts">
            <KeyboardRoundedIcon sx={{ fontSize: 19 }} />
          </IconButton>
        </Tooltip>
      </Stack>
      <Divider />

      {/* Script / preset switcher */}
      <Stack spacing={0.75} sx={{ px: 1.5, pt: 1.1 }}>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <Select
            size="small"
            fullWidth
            value={active?.id ?? ''}
            disabled={running}
            onChange={(e) => {
              setActiveId(String(e.target.value));
              setTab(0);
              setError('');
            }}
            // minWidth 0 lets a long script name shrink with an ellipsis instead of pushing the buttons off a narrow panel.
            sx={{ minWidth: 0 }}
          >
            {scripts.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
          </Select>
          <Tooltip title="New script">
            <span>
              <IconButton size="small" disabled={running} onClick={() => addScript('Script ' + (scripts.length + 1), [{ type: 'log', message: 'Hello from FlowPilot', level: 'info' }])}>
                <AddRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Duplicate">
            <span>
              <IconButton size="small" disabled={running || !active} onClick={duplicateActive}>
                <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Import JSON">
            <span>
              <IconButton size="small" disabled={running} onClick={() => fileInputRef.current?.click()}>
                <FileUploadRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Export JSON">
            <span>
              <IconButton size="small" disabled={!active} onClick={exportActiveJson}>
                <FileDownloadRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          {isDefault ? (
            <Tooltip title="Reset Default">
              <span>
                <IconButton size="small" disabled={running} onClick={resetDefault}>
                  <RestartAltRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          ) : (
            <Tooltip title="Delete script">
              <span>
                <IconButton size="small" color="error" disabled={running || !active} onClick={deleteActive}>
                  <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </span>
            </Tooltip>
          )}
          <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={importJson} />
        </Stack>
        {active && !isDefault && (
          <TextField
            size="small"
            fullWidth
            label="Script name"
            value={active.name}
            disabled={running}
            onChange={(e) => renameActive(e.target.value)}
          />
        )}
        {active?.description && (
          <Typography variant="small" color="text.secondary">
            {active.description}
          </Typography>
        )}
        {presetOutdated && (
          <Alert
            severity="info"
            action={
              <Button size="dense" color="inherit" disabled={running} onClick={resetDefault}>
                Update
              </Button>
            }
          >
            This preset has newer built-in steps. Update replaces your copy, including any changes you made to it.
          </Alert>
        )}
      </Stack>

      {needsFolder && (
        <Stack spacing={0.5} sx={{ px: 1.5, pt: 1 }}>
          <Button variant="outlined" fullWidth disabled={running} startIcon={<FolderOpenRoundedIcon />} onClick={pickFolder}>
            {folderName ? 'Folder: ' + folderName : 'Pick Local Folder'}
          </Button>
          {folderName && (
            <Typography variant="small" color="text.secondary">
              {plural(folderSummary.folders, 'folder')} · {plural(folderSummary.files, 'file')}
            </Typography>
          )}
        </Stack>
      )}

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="fullWidth"
        sx={{ mt: 1, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="Steps / JSON" />
        <Tab label={'Extracted Data (' + rows.length + ')'} />
        <Tab label={'Logs (' + logs.length + ')'} />
      </Tabs>

      <Stack sx={{ flex: 1, p: 1.5, overflowY: 'auto' }} spacing={1}>
        {error && (
          <Alert severity="error" onClose={() => setError('')}>
            {error}
          </Alert>
        )}
        {tab === 0 && active && <ScriptEditor script={active} onChangeScript={updateActiveScript} activeAction={running ? activeAction : null} disabled={running} />}
        {tab === 1 && <ExtractedDataPanel rows={rows} />}
        {tab === 2 && (
          <Stack spacing={0.75}>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button size="dense" variant="text" disabled={!logs.length} onClick={() => downloadJson('flowpilot-logs-' + stamp() + '.json', logs)}>
                Export logs
              </Button>
            </Box>
            <LiveLogPanel logs={logs} onClear={() => setLogs([])} />
          </Stack>
        )}
      </Stack>

      <Stack spacing={1} sx={{ p: 1.5, borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
        {question && (
          <AskCard
            key={question.id}
            request={question.request}
            onAnswer={(choice, text) => {
              question.answer({ choice, text });
              setQuestion(null);
            }}
          />
        )}
        {(running || progress.total > 0) && (
          <Box>
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.4 }}>
              <Typography variant="small" color="text.secondary">
                Step {progress.done} / {progress.total}
              </Typography>
              <Typography variant="small" color="text.secondary">
                {pct}% · {formatElapsed(elapsedMs)}
              </Typography>
            </Stack>
            <LinearProgress variant={running && progress.total === 0 ? 'indeterminate' : 'determinate'} value={pct} sx={{ height: 6, borderRadius: 3 }} />
          </Box>
        )}
        <Stack direction="row" spacing={1}>
          <Tooltip title="Run (Ctrl/⌘+Enter · Global: Alt+Shift+R)">
            <span style={{ flex: 1 }}>
              <Button fullWidth variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={handleRun} disabled={running}>
                {running ? (paused ? 'Paused' : 'Running…') : 'Run'}
              </Button>
            </span>
          </Tooltip>
          <Tooltip title="Pause / Resume (Alt+P · Global: Alt+Shift+P)">
            <span>
              <IconButtonLike paused={paused} running={running} onClick={handleTogglePause} />
            </span>
          </Tooltip>
          <Tooltip title="Stop (Esc / Alt+S · Global: Alt+Shift+S)">
            <span>
              <Button variant="outlined" color="error" onClick={handleStop} disabled={!running} sx={{ minWidth: 44, px: 1 }} aria-label="Stop">
                <StopRoundedIcon />
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Stack>

      <HotkeysDialog open={hotkeysOpen} onClose={() => setHotkeysOpen(false)} />
      <GuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
    </Stack>
  );
}

function IconButtonLike({ paused, running, onClick }: { paused: boolean; running: boolean; onClick: () => void }) {
  return (
    <Button
      variant="outlined"
      color={paused ? 'warning' : 'inherit'}
      onClick={onClick}
      disabled={!running}
      sx={{ minWidth: 44, px: 1 }}
      aria-label={paused ? 'Resume' : 'Pause'}
    >
      {paused ? <PlayArrowRoundedIcon /> : <PauseRoundedIcon />}
    </Button>
  );
}
