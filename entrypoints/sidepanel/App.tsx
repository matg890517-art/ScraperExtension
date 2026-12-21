import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  LinearProgress,
  Stack,
  Tab,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import KeyboardRoundedIcon from '@mui/icons-material/KeyboardRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import CodeRoundedIcon from '@mui/icons-material/CodeRounded';
import { browser } from 'wxt/browser';

import {
  AutomationAbortedError,
  createPauseController,
  runScript,
} from './automation/engine';
import {
  downloadJson,
  indexLocalGameDirectory,
  runDareHopAuditor,
  runDareHopUploader,
  type IndexedGameFolder,
} from './automation/darehopPresets';
import type {
  AuditGameRow,
  AuditStudioResult,
  DareHopUploaderConfig,
  LogEntry,
  LogLevel,
  PresetKey,
  SavedScript,
  Script,
  UploaderGameResult,
} from './automation/types';
import {
  createScriptRecord,
  loadSavedScripts,
  loadSessionPassword,
  saveCustomScripts,
  saveSessionPassword,
} from './storage/scriptsStorage';
import PresetConfigPanel from './components/PresetConfigPanel';
import UploaderResultsPanel from './components/UploaderResultsPanel';
import OpsAuditDashboard from './components/OpsAuditDashboard';
import CustomScriptEditor from './components/CustomScriptEditor';
import LiveLogPanel from './components/LiveLogPanel';
import HotkeysDialog from './components/HotkeysDialog';

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  const [preset, setPreset] = useState<PresetKey>('darehop-uploader');
  const [subTab, setSubTab] = useState<number>(0);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);

  // Run state
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<'Ready' | 'Running' | 'Paused' | 'Completed' | 'Stopped' | 'Failed'>('Ready');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [elapsedMs, setElapsedMs] = useState(0);
  const [rateLimit, setRateLimit] = useState({ seconds: 0, context: '' });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);

  // Preset config (password kept runtime-only in React state by default)
  const [config, setConfig] = useState<DareHopUploaderConfig>({
    password: '',
    startStudio: 1,
    endStudio: 71,
    uploadCover: true,
    fullMetadata: true,
    skipAlreadySubmitted: true,
    includeDropped: false,
    dryRun: false,
  });
  const [persistSessionPw, setPersistSessionPw] = useState(false);

  // Local folder index for Preset #1
  const [folderName, setFolderName] = useState('');
  const [folderIndex, setFolderIndex] = useState<Map<string, IndexedGameFolder>>(new Map());

  // Preset results
  const [uploadResults, setUploadResults] = useState<UploaderGameResult[]>([]);
  const [auditStudios, setAuditStudios] = useState<AuditStudioResult[]>([]);
  const [auditRows, setAuditRows] = useState<AuditGameRow[]>([]);

  // Custom scripts
  const [scripts, setScripts] = useState<SavedScript[]>([]);
  const [activeScriptId, setActiveScriptId] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const pauseRef = useRef<ReturnType<typeof createPauseController> | null>(null);
  const startTimeRef = useRef<number>(0);

  const appendLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => {
      const next = [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ts: Date.now(),
          level,
          message,
        },
      ];
      return next.length > 500 ? next.slice(-500) : next;
    });
  }, []);

  // Load saved custom scripts on mount
  useEffect(() => {
    loadSavedScripts().then((list) => {
      setScripts(list);
      if (list[0]) setActiveScriptId(list[0].id);
    });
    loadSessionPassword().then((savedPw) => {
      if (savedPw) {
        setPersistSessionPw(true);
        setConfig((prev) => ({ ...prev, password: savedPw }));
      }
    });
  }, []);

  // Elapsed timer while running
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 500);
    return () => clearInterval(id);
  }, [running]);

  const handleConfigChange = useCallback(
    (patch: Partial<DareHopUploaderConfig>) => {
      setConfig((prev) => {
        const next = { ...prev, ...patch };
        if (persistSessionPw && patch.password !== undefined) {
          saveSessionPassword(patch.password);
        }
        return next;
      });
    },
    [persistSessionPw],
  );

  const handleTogglePersistSessionPw = useCallback(
    (enabled: boolean) => {
      setPersistSessionPw(enabled);
      if (enabled) {
        saveSessionPassword(config.password);
      } else {
        saveSessionPassword('');
      }
    },
    [config.password],
  );

  const handlePickFolder = useCallback(async () => {
    try {
      const picker = (window as any).showDirectoryPicker as
        | (() => Promise<FileSystemDirectoryHandle>)
        | undefined;
      if (!picker) {
        setError('File System Access API (showDirectoryPicker) is unavailable in this browser.');
        return;
      }
      const handle = await picker();
      const idx = await indexLocalGameDirectory(handle);
      setFolderName(handle.name);
      setFolderIndex(idx);
      setError('');
      appendLog('success', `Indexed ${idx.size} game subfolders from "${handle.name}".`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Failed to open directory.');
    }
  }, [appendLog]);

  // Custom script CRUD
  const persistScripts = useCallback((next: SavedScript[]) => {
    setScripts(next);
    saveCustomScripts(next);
  }, []);

  const handleUpdateScript = useCallback(
    (id: string, patch: Partial<SavedScript>) => {
      setScripts((prev) => {
        const next = prev.map((s) => (s.id === id ? { ...s, ...patch } : s));
        saveCustomScripts(next);
        return next;
      });
    },
    [],
  );

  const handleCreateScript = useCallback(
    (name: string, script: Script) => {
      const rec = createScriptRecord(name, script);
      setScripts((prev) => {
        const next = [...prev, rec];
        saveCustomScripts(next);
        return next;
      });
      setActiveScriptId(rec.id);
    },
    [],
  );

  const handleDuplicateScript = useCallback(
    (id: string) => {
      const orig = scripts.find((s) => s.id === id);
      if (!orig) return;
      handleCreateScript(`${orig.name} (Copy)`, structuredClone(orig.script));
    },
    [scripts, handleCreateScript],
  );

  const handleDeleteScript = useCallback(
    (id: string) => {
      const next = scripts.filter((s) => s.id !== id);
      if (next.length === 0) return;
      persistScripts(next);
      if (activeScriptId === id && next[0]) setActiveScriptId(next[0].id);
    },
    [scripts, activeScriptId, persistScripts],
  );

  const handleExportActive = useCallback(() => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (preset === 'darehop-uploader' && uploadResults.length > 0) {
      downloadJson(`darehop-upload-report-${stamp}.json`, uploadResults);
      appendLog('info', 'Exported DareHop upload report JSON.');
      return;
    }
    if (preset === 'darehop-auditor' && auditRows.length > 0) {
      downloadJson(`darehop-ops-audit-${stamp}.json`, {
        studios: auditStudios,
        rows: auditRows,
      });
      appendLog('info', 'Exported DareHop ops audit report JSON.');
      return;
    }
    downloadJson(`scraper-extension-logs-${stamp}.json`, logs);
    appendLog('info', 'Exported live logs JSON.');
  }, [preset, uploadResults, auditStudios, auditRows, logs, appendLog]);

  const handleStop = useCallback(() => {
    if (!running) return;
    abortRef.current?.abort();
    pauseRef.current?.resume();
    setPaused(false);
    setStatus('Stopped');
    appendLog('warn', 'Stop requested by user.');
  }, [running, appendLog]);

  const handleTogglePause = useCallback(() => {
    if (!running || !pauseRef.current) return;
    if (pauseRef.current.isPaused()) {
      pauseRef.current.resume();
      setPaused(false);
      setStatus('Running');
      appendLog('info', 'Resumed execution.');
    } else {
      pauseRef.current.pause();
      setPaused(true);
      setStatus('Paused');
      appendLog('warn', 'Paused execution.');
    }
  }, [running, appendLog]);

  const handleRun = useCallback(async () => {
    if (running) return;

    if (preset === 'darehop-uploader') {
      if (!config.dryRun && !config.password.trim()) {
        setError('Enter the DareHop studio password (or enable Dry-Run).');
        return;
      }
      if (folderIndex.size === 0) {
        setError('Pick the local production-upload-104 folder first.');
        return;
      }
    } else if (preset === 'darehop-auditor') {
      if (!config.password.trim()) {
        setError('Enter the DareHop studio password to run the ops audit.');
        return;
      }
    }

    const ac = new AbortController();
    const pc = createPauseController();
    abortRef.current = ac;
    pauseRef.current = pc;
    startTimeRef.current = Date.now();

    setRunning(true);
    setPaused(false);
    setStatus('Running');
    setError('');
    setElapsedMs(0);
    setProgress({ done: 0, total: 0 });
    setRateLimit({ seconds: 0, context: '' });
    setActiveStepIndex(null);

    try {
      if (preset === 'darehop-uploader') {
        setUploadResults([]);
        setSubTab(1);
        await runDareHopUploader(config, folderIndex, {
          signal: ac.signal,
          pause: pc,
          onLog: appendLog,
          onProgress: (done, total) => setProgress({ done, total }),
          onRateLimit: (seconds, context) => setRateLimit({ seconds, context }),
          onResult: (res) => setUploadResults((prev) => [...prev, res]),
        });
      } else if (preset === 'darehop-auditor') {
        setAuditStudios([]);
        setAuditRows([]);
        setSubTab(1);
        await runDareHopAuditor(
          {
            password: config.password,
            startStudio: config.startStudio,
            endStudio: config.endStudio,
            includeDropped: config.includeDropped,
          },
          {
            signal: ac.signal,
            pause: pc,
            onLog: appendLog,
            onProgress: (done, total) => setProgress({ done, total }),
            onRateLimit: (seconds, context) => setRateLimit({ seconds, context }),
            onStudioResult: (st, rows) => {
              setAuditStudios((prev) => [...prev, st]);
              setAuditRows((prev) => [...prev, ...rows]);
            },
          },
        );
      } else {
        const activeScript = scripts.find((s) => s.id === activeScriptId);
        if (!activeScript || activeScript.script.length === 0) {
          throw new Error('Select a non-empty custom script to run.');
        }
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (tab?.id == null) throw new Error('No active browser tab found.');
        appendLog('info', `Running custom script "${activeScript.name}" (${activeScript.script.length} steps)...`);
        setProgress({ done: 0, total: activeScript.script.length });
        await runScript(tab.id, activeScript.script, {
          signal: ac.signal,
          pause: pc,
          onLog: appendLog,
          onRateLimit: (seconds, context) => setRateLimit({ seconds, context }),
          onStep: (idx, total) => {
            setActiveStepIndex(idx);
            setProgress({ done: idx + 1, total });
          },
        });
        appendLog('success', `Completed "${activeScript.name}".`);
      }

      setStatus('Completed');
    } catch (err) {
      if (err instanceof AutomationAbortedError || (err instanceof DOMException && err.name === 'AbortError')) {
        setStatus('Stopped');
        appendLog('warn', 'Run stopped.');
      } else {
        const msg = err instanceof Error ? err.message : 'Automation failed.';
        setStatus('Failed');
        setError(msg);
        appendLog('error', msg);
      }
    } finally {
      setRunning(false);
      setPaused(false);
      setActiveStepIndex(null);
      setRateLimit({ seconds: 0, context: '' });
      setElapsedMs(Date.now() - startTimeRef.current);
      abortRef.current = null;
      pauseRef.current = null;
    }
  }, [running, preset, config, folderIndex, scripts, activeScriptId, appendLog]);

  // Keep latest handlers in refs for global commands & keydown listener
  const handlersRef = useRef({
    handleRun,
    handleTogglePause,
    handleStop,
    handleExportActive,
    running,
  });
  handlersRef.current = {
    handleRun,
    handleTogglePause,
    handleStop,
    handleExportActive,
    running,
  };

  // Listen to Chrome global commands relayed by background.ts
  useEffect(() => {
    const listener = (message: unknown) => {
      if (
        !message ||
        typeof message !== 'object' ||
        (message as any).type !== 'SCRAPER_EXT_COMMAND'
      ) {
        return;
      }
      const cmd = (message as any).command;
      if (cmd === 'run-active-preset') handlersRef.current.handleRun();
      else if (cmd === 'toggle-pause') handlersRef.current.handleTogglePause();
      else if (cmd === 'stop-run') handlersRef.current.handleStop();
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  // Sidepanel keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Ctrl/Cmd + Enter always runs
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handlersRef.current.handleRun();
        return;
      }

      // Escape stops active run (or closes hotkeys dialog naturally)
      if (e.key === 'Escape' && handlersRef.current.running) {
        e.preventDefault();
        handlersRef.current.handleStop();
        return;
      }

      if (isEditable) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'p') {
          e.preventDefault();
          handlersRef.current.handleTogglePause();
        } else if (key === 's') {
          e.preventDefault();
          handlersRef.current.handleStop();
        } else if (key === '1') {
          e.preventDefault();
          setPreset('darehop-uploader');
          setSubTab(0);
        } else if (key === '2') {
          e.preventDefault();
          setPreset('darehop-auditor');
          setSubTab(0);
        } else if (key === '3') {
          e.preventDefault();
          setPreset('custom');
          setSubTab(0);
        } else if (key === 'e') {
          e.preventDefault();
          handlersRef.current.handleExportActive();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <Stack
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        color: 'text.primary',
      }}
    >
      {/* Compact Header */}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 1.5, py: 1.25 }}>
        <Stack
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            width: 34,
            height: 34,
            borderRadius: 1.25,
            color: 'primary.contrastText',
            background: (t) =>
              `linear-gradient(135deg, ${t.palette.primary.main}, ${t.palette.primary.dark})`,
          }}
        >
          <AutoAwesomeRoundedIcon sx={{ fontSize: 19 }} />
        </Stack>
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography variant="subtitle2" sx={{ lineHeight: 1.2, letterSpacing: '-0.02em' }} noWrap>
            ScraperExtension
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }} noWrap>
            {elapsedMs > 0 ? `Elapsed ${formatElapsed(elapsedMs)}` : 'Automation & DareHop Ops'}
          </Typography>
        </Stack>
        <Chip
          size="small"
          label={status}
          color={
            status === 'Completed'
              ? 'success'
              : status === 'Failed'
                ? 'error'
                : status === 'Paused' || status === 'Stopped'
                  ? 'warning'
                  : running
                    ? 'info'
                    : 'default'
          }
          variant="outlined"
          sx={{ height: 22, fontSize: '0.68rem' }}
        />
        <Tooltip title="Keyboard shortcuts">
          <IconButton size="small" onClick={() => setHotkeysOpen(true)} aria-label="Keyboard shortcuts">
            <KeyboardRoundedIcon sx={{ fontSize: 19 }} />
          </IconButton>
        </Tooltip>
      </Stack>

      <Divider />

      {/* Top Preset & Script Switcher */}
      <Box sx={{ px: 1.5, pt: 1.25, pb: 0.75 }}>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={preset}
          disabled={running}
          onChange={(_, val: PresetKey | null) => {
            if (val) {
              setPreset(val);
              setSubTab(0);
              setError('');
            }
          }}
          sx={{
            '& .MuiToggleButton-root': {
              py: 0.65,
              px: 0.75,
              fontSize: '0.72rem',
              textTransform: 'none',
              fontWeight: 700,
              gap: 0.5,
            },
          }}
        >
          <ToggleButton value="darehop-uploader">
            <CloudUploadRoundedIcon sx={{ fontSize: 15 }} />
            #1 Uploader
          </ToggleButton>
          <ToggleButton value="darehop-auditor">
            <AssessmentRoundedIcon sx={{ fontSize: 15 }} />
            #2 Ops Audit
          </ToggleButton>
          <ToggleButton value="custom">
            <CodeRoundedIcon sx={{ fontSize: 15 }} />
            Custom
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {/* Sub-Tabs */}
      <Tabs
        value={subTab}
        onChange={(_, v) => setSubTab(v)}
        variant="fullWidth"
        sx={{
          minHeight: 34,
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': { minHeight: 34, py: 0.5, fontSize: '0.74rem', textTransform: 'none' },
        }}
      >
        {preset === 'custom' ? (
          [
            <Tab key="editor" label="Editor" />,
            <Tab key="logs" label={`Logs (${logs.length})`} />,
          ]
        ) : (
          [
            <Tab key="config" label="Configure" />,
            <Tab
              key="results"
              label={
                preset === 'darehop-uploader'
                  ? `Results (${uploadResults.length})`
                  : `Dashboard (${auditRows.length})`
              }
            />,
            <Tab key="logs" label={`Logs (${logs.length})`} />,
          ]
        )}
      </Tabs>

      {/* Main Content Area */}
      <Stack sx={{ flex: 1, p: 1.5, overflowY: 'auto' }} spacing={1.25}>
        {error && (
          <Alert severity="error" onClose={() => setError('')} sx={{ py: 0.5, fontSize: '0.75rem' }}>
            {error}
          </Alert>
        )}

        {preset === 'darehop-uploader' && subTab === 0 && (
          <PresetConfigPanel
            mode="uploader"
            config={config}
            onChange={handleConfigChange}
            persistSessionPw={persistSessionPw}
            onTogglePersistSessionPw={handleTogglePersistSessionPw}
            folderName={folderName}
            matchedFolderCount={folderIndex.size}
            onPickFolder={handlePickFolder}
            disabled={running}
          />
        )}

        {preset === 'darehop-uploader' && subTab === 1 && (
          <UploaderResultsPanel results={uploadResults} />
        )}

        {preset === 'darehop-uploader' && subTab === 2 && (
          <LiveLogPanel
            logs={logs}
            rateLimitSeconds={rateLimit.seconds}
            rateLimitContext={rateLimit.context}
            onClear={() => setLogs([])}
          />
        )}

        {preset === 'darehop-auditor' && subTab === 0 && (
          <PresetConfigPanel
            mode="auditor"
            config={config}
            onChange={handleConfigChange}
            persistSessionPw={persistSessionPw}
            onTogglePersistSessionPw={handleTogglePersistSessionPw}
            folderName={folderName}
            matchedFolderCount={folderIndex.size}
            disabled={running}
          />
        )}

        {preset === 'darehop-auditor' && subTab === 1 && (
          <OpsAuditDashboard studios={auditStudios} rows={auditRows} />
        )}

        {preset === 'darehop-auditor' && subTab === 2 && (
          <LiveLogPanel
            logs={logs}
            rateLimitSeconds={rateLimit.seconds}
            rateLimitContext={rateLimit.context}
            onClear={() => setLogs([])}
          />
        )}

        {preset === 'custom' && subTab === 0 && (
          <CustomScriptEditor
            scripts={scripts}
            activeScriptId={activeScriptId}
            onSelectScript={setActiveScriptId}
            onUpdateScript={handleUpdateScript}
            onCreateScript={handleCreateScript}
            onDuplicateScript={handleDuplicateScript}
            onDeleteScript={handleDeleteScript}
            activeStepIndex={activeStepIndex}
            disabled={running}
          />
        )}

        {preset === 'custom' && subTab === 1 && (
          <LiveLogPanel
            logs={logs}
            rateLimitSeconds={rateLimit.seconds}
            rateLimitContext={rateLimit.context}
            onClear={() => setLogs([])}
          />
        )}
      </Stack>

      {/* Sticky Bottom Run Controls & Progress */}
      <Stack
        spacing={1}
        sx={{
          p: 1.5,
          borderTop: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        {(running || progress.total > 0) && (
          <Box>
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.4 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                Progress: {progress.done} / {progress.total}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                {progressPct}%
              </Typography>
            </Stack>
            <LinearProgress
              variant={running && progress.total === 0 ? 'indeterminate' : 'determinate'}
              value={progressPct}
              sx={{ height: 6, borderRadius: 3 }}
            />
          </Box>
        )}

        <Stack direction="row" spacing={1}>
          <Tooltip title="Run (Ctrl/⌘+Enter · Global: Alt+Shift+R)">
            <span style={{ flex: 1 }}>
              <Button
                fullWidth
                variant="contained"
                size="small"
                startIcon={<PlayArrowRoundedIcon />}
                onClick={handleRun}
                disabled={running}
                sx={{ minHeight: 38 }}
              >
                {running
                  ? paused
                    ? 'Paused'
                    : 'Running…'
                  : preset === 'darehop-uploader'
                    ? config.dryRun
                      ? 'Dry-Run #1'
                      : 'Run Uploader'
                    : preset === 'darehop-auditor'
                      ? 'Run Audit'
                      : 'Run Script'}
              </Button>
            </span>
          </Tooltip>

          <Tooltip title="Pause / Resume (Alt+P · Global: Alt+Shift+P)">
            <span>
              <Button
                variant="outlined"
                color={paused ? 'warning' : 'inherit'}
                size="small"
                onClick={handleTogglePause}
                disabled={!running}
                sx={{ minHeight: 38, minWidth: 44, px: 1 }}
                aria-label={paused ? 'Resume' : 'Pause'}
              >
                {paused ? <PlayArrowRoundedIcon /> : <PauseRoundedIcon />}
              </Button>
            </span>
          </Tooltip>

          <Tooltip title="Stop (Esc / Alt+S · Global: Alt+Shift+S)">
            <span>
              <Button
                variant="outlined"
                color="error"
                size="small"
                onClick={handleStop}
                disabled={!running}
                sx={{ minHeight: 38, minWidth: 44, px: 1 }}
                aria-label="Stop"
              >
                <StopRoundedIcon />
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Stack>

      <HotkeysDialog open={hotkeysOpen} onClose={() => setHotkeysOpen(false)} />
    </Stack>
  );
}
