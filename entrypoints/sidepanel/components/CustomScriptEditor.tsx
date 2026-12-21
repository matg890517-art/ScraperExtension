import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import FileUploadRoundedIcon from '@mui/icons-material/FileUploadRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import { validateScript } from '../automation/engine';
import { downloadJson } from '../automation/darehopPresets';
import type { Action, SavedScript, Script } from '../automation/types';
import { SAMPLE_SCRIPTS } from '../storage/scriptsStorage';
import ScriptStepItem from './ScriptStepItem';

interface CustomScriptEditorProps {
  scripts: SavedScript[];
  activeScriptId: string;
  onSelectScript: (id: string) => void;
  onUpdateScript: (id: string, patch: Partial<SavedScript>) => void;
  onCreateScript: (name: string, script: Script) => void;
  onDuplicateScript: (id: string) => void;
  onDeleteScript: (id: string) => void;
  activeStepIndex: number | null;
  disabled: boolean;
}

const ACTION_SNIPPETS: Record<string, Action> = {
  navigate: { type: 'navigate', url: 'https://dev.darehop.com', waitUntil: 'complete' },
  click: { type: 'click', text: 'Login' },
  clickSelector: { type: 'clickSelector', selector: 'button[type="submit"]' },
  type: { type: 'type', text: 'Email', value: '{{email}}' },
  typeSelector: { type: 'typeSelector', selector: 'input[name="email"]', value: 'user@example.com' },
  select: { type: 'select', target: 'Category', value: 'arcade', by: 'label' },
  waitFor: { type: 'waitFor', text: 'Dashboard', timeout: 8000 },
  waitForSelector: { type: 'waitForSelector', selector: 'main', timeout: 8000 },
  extract: { type: 'extract', selector: 'h1', saveAs: 'pageTitle' },
  httpRequest: {
    type: 'httpRequest',
    method: 'GET',
    url: 'https://dev.darehop.com/api/dev/me',
    credentials: 'include',
    retryOn429: true,
    saveAs: 'me',
  },
  setVar: { type: 'setVar', name: 'myVar', value: 'hello' },
  forEach: {
    type: 'forEach',
    itemsVar: 'items',
    itemVar: 'item',
    steps: [{ type: 'log', message: 'Processing {{item}}', level: 'info' }],
  },
  if: {
    type: 'if',
    condition: { var: 'meStatus', op: 'eq', value: '200' },
    then: [{ type: 'log', message: 'OK', level: 'success' }],
  },
  log: { type: 'log', message: 'Step completed', level: 'info' },
  wait: { type: 'wait', ms: 1000 },
};

const ACTION_DESCRIPTIONS: Record<string, string> = {
  click: 'Click by text',
  type: 'Type into field',
  wait: 'Pause execution',
  waitFor: 'Wait for text',
  navigate: 'Navigate tab',
  clickSelector: 'Click CSS selector',
  typeSelector: 'Type into selector',
  waitForSelector: 'Wait for selector',
  select: 'Select option',
  uploadFile: 'Attach file to input',
  httpRequest: 'HTTP / API request',
  api: 'HTTP / API request',
  extract: 'Extract DOM value',
  setVar: 'Set variable',
  forEach: 'Loop over items',
  loop: 'Loop over items',
  if: 'Conditional branch',
  log: 'Write log entry',
};

export default function CustomScriptEditor({
  scripts,
  activeScriptId,
  onSelectScript,
  onUpdateScript,
  onCreateScript,
  onDuplicateScript,
  onDeleteScript,
  activeStepIndex,
  disabled,
}: CustomScriptEditorProps) {
  const active = scripts.find((s) => s.id === activeScriptId) ?? scripts[0];
  const [rawJson, setRawJson] = useState(() =>
    JSON.stringify(active?.script ?? [], null, 2),
  );
  const [parseError, setParseError] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'json' | 'steps'>('json');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (active) {
      setRawJson(JSON.stringify(active.script, null, 2));
      setParseError([]);
    }
  }, [active?.id]);

  const handleJsonChange = (nextText: string) => {
    setRawJson(nextText);
    try {
      const parsed = JSON.parse(nextText);
      const check = validateScript(parsed);
      if (check.valid && check.script && active) {
        setParseError([]);
        onUpdateScript(active.id, { script: check.script, updatedAt: Date.now() });
      } else {
        setParseError(check.errors);
      }
    } catch (err) {
      setParseError([err instanceof Error ? err.message : 'Invalid JSON']);
    }
  };

  const insertAction = (key: string) => {
    if (!active) return;
    const snippet = ACTION_SNIPPETS[key];
    if (!snippet) return;
    const nextScript = [...active.script, snippet];
    const nextText = JSON.stringify(nextScript, null, 2);
    setRawJson(nextText);
    setParseError([]);
    onUpdateScript(active.id, { script: nextScript, updatedAt: Date.now() });
  };

  const handleExport = () => {
    if (!active) return;
    downloadJson(`${active.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, active);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidateScript = Array.isArray(parsed) ? parsed : parsed?.script;
      const check = validateScript(candidateScript);
      if (!check.valid || !check.script) {
        setParseError(check.errors);
      } else {
        const name =
          typeof parsed?.name === 'string' && parsed.name.trim()
            ? parsed.name.trim()
            : file.name.replace(/.json$/i, '');
        onCreateScript(name, check.script);
        setParseError([]);
      }
    } catch (err) {
      setParseError([err instanceof Error ? err.message : 'Failed to import JSON']);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <Stack spacing={1.25}>
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1.5 }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Select
              size="small"
              fullWidth
              disabled={disabled}
              value={active?.id ?? ''}
              onChange={(e) => onSelectScript(String(e.target.value))}
              sx={{ fontSize: '0.8rem' }}
            >
              {scripts.map((s) => (
                <MenuItem key={s.id} value={s.id} sx={{ fontSize: '0.8rem' }}>
                  {s.name} ({s.script.length})
                </MenuItem>
              ))}
            </Select>

            <Tooltip title="New script">
              <span>
                <IconButton
                  size="small"
                  disabled={disabled}
                  onClick={() =>
                    onCreateScript(`Script ${scripts.length + 1}`, [
                      { type: 'log', message: 'Hello from custom script', level: 'info' },
                    ])
                  }
                >
                  <AddRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Duplicate">
              <span>
                <IconButton
                  size="small"
                  disabled={disabled || !active}
                  onClick={() => active && onDuplicateScript(active.id)}
                >
                  <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Delete">
              <span>
                <IconButton
                  size="small"
                  color="error"
                  disabled={disabled || scripts.length <= 1 || !active}
                  onClick={() => active && onDeleteScript(active.id)}
                >
                  <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>

          {active && (
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              <TextField
                size="small"
                fullWidth
                label="Script Name"
                value={active.name}
                disabled={disabled}
                onChange={(e) => onUpdateScript(active.id, { name: e.target.value })}
                sx={{ '& .MuiInputBase-input': { py: 0.65, fontSize: '0.78rem' } }}
              />
              <Tooltip title="Import JSON">
                <span>
                  <IconButton
                    size="small"
                    disabled={disabled}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FileUploadRoundedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Export JSON">
                <span>
                  <IconButton size="small" onClick={handleExport}>
                    <FileDownloadRoundedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={handleImport}
              />
            </Stack>
          )}
        </Stack>
      </Paper>

      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={0.5}>
          <Chip
            size="small"
            clickable
            label="JSON Editor"
            color={viewMode === 'json' ? 'primary' : 'default'}
            variant={viewMode === 'json' ? 'filled' : 'outlined'}
            onClick={() => setViewMode('json')}
          />
          <Chip
            size="small"
            clickable
            label={`Steps (${active?.script.length ?? 0})`}
            color={viewMode === 'steps' ? 'primary' : 'default'}
            variant={viewMode === 'steps' ? 'filled' : 'outlined'}
            onClick={() => setViewMode('steps')}
          />
        </Stack>
        <Button
          size="small"
          variant="text"
          disabled={disabled}
          onClick={() => {
            const sample = SAMPLE_SCRIPTS[1];
            if (sample) onCreateScript(sample.name, sample.script);
          }}
          sx={{ minHeight: 26, fontSize: '0.7rem', px: 0.75 }}
        >
          + Load Sample
        </Button>
      </Stack>

      <Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, fontSize: '0.68rem' }}>
          Quick-insert action:
        </Typography>
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {Object.keys(ACTION_SNIPPETS).map((key) => (
            <Chip
              key={key}
              size="small"
              clickable
              disabled={disabled}
              variant="outlined"
              label={`+ ${key}`}
              onClick={() => insertAction(key)}
              sx={{ height: 21, fontSize: '0.67rem' }}
            />
          ))}
        </Stack>
      </Box>

      {parseError.length > 0 && (
        <Alert severity="error" sx={{ py: 0.5, fontSize: '0.72rem' }}>
          {parseError.slice(0, 3).map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </Alert>
      )}

      {viewMode === 'json' ? (
        <TextField
          multiline
          minRows={10}
          maxRows={16}
          fullWidth
          disabled={disabled}
          value={rawJson}
          onChange={(e) => handleJsonChange(e.target.value)}
          slotProps={{
            input: {
              sx: {
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: '0.72rem',
                lineHeight: 1.45,
                bgcolor: '#0F141A',
              },
            },
          }}
        />
      ) : (
        <Stack spacing={0.75}>
          {(active?.script ?? []).map((action, idx) => (
            <ScriptStepItem
              key={`${action.type}-${idx}`}
              action={action}
              index={idx}
              active={activeStepIndex === idx}
              description={ACTION_DESCRIPTIONS[action.type] ?? action.type}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
