import { useEffect, useState } from 'react';
import { Alert, Box, Chip, Stack, TextField, Typography } from '@mui/material';
import { validateScript } from '../automation/engine';
import type { Action, SavedScript } from '../automation/types';
import ScriptStepItem from './ScriptStepItem';

interface Props {
  script: SavedScript;
  onChangeScript: (script: Action[]) => void;
  activeAction: Action | null;
  disabled: boolean;
}

const SNIPPETS: Record<string, Action> = {
  navigate: { type: 'navigate', url: '/console/games/new' },
  click: { type: 'click', text: 'Save' },
  clickSelector: { type: 'clickSelector', selector: 'button.pri' },
  type: { type: 'type', text: 'Title', value: '{{item.title}}' },
  typeSelector: { type: 'typeSelector', selector: 'input[name="title"]', value: 'Hello' },
  select: { type: 'select', target: 'Main category', value: 'Puzzle' },
  uploadFile: { type: 'uploadFile', fileVar: 'item.zipFile', accept: 'zip' },
  wait: { type: 'wait', ms: 1000 },
  waitFor: { type: 'waitFor', text: 'Saved', timeout: 10000 },
  waitForSelector: { type: 'waitForSelector', selector: 'table', timeout: 10000 },
  scroll: { type: 'scroll', to: 'bottom', times: 3 },
  pressKey: { type: 'pressKey', key: 'Enter' },
  extract: { type: 'extract', selector: 'h1', saveAs: 'heading' },
  extractAll: { type: 'extractAll', selector: 'table tbody tr', saveAs: 'rows' },
  setVar: { type: 'setVar', name: 'myVar', value: 'hello' },
  forEach: { type: 'forEach', source: '$localFolders', itemVar: 'item', steps: [{ type: 'log', message: '{{item.folderName}}' }] },
  if: { type: 'if', condition: { var: 'item.coverFile', op: 'exists' }, then: [{ type: 'log', message: 'Has cover' }] },
  log: { type: 'log', message: 'Step done', level: 'info' },
};

export default function ScriptEditor({ script, onChangeScript, activeAction, disabled }: Props) {
  const [view, setView] = useState<'steps' | 'json'>('steps');
  const [raw, setRaw] = useState(() => JSON.stringify(script.script, null, 2));
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setRaw(JSON.stringify(script.script, null, 2));
    setErrors([]);
  }, [script.id]);

  // Keep the JSON view in sync when steps change elsewhere (chips, reset).
  useEffect(() => {
    if (view === 'steps') setRaw(JSON.stringify(script.script, null, 2));
  }, [script.script, view]);

  const onJson = (text: string) => {
    setRaw(text);
    try {
      const parsed = JSON.parse(text);
      const check = validateScript(parsed);
      if (check.valid && check.script) {
        setErrors([]);
        onChangeScript(check.script);
      } else {
        setErrors(check.errors);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Invalid JSON']);
    }
  };

  const insert = (key: string) => {
    const snip = SNIPPETS[key];
    if (!snip) return;
    onChangeScript([...script.script, structuredClone(snip)]);
  };

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
        <Chip size="small" clickable label={'Steps (' + script.script.length + ')'} color={view === 'steps' ? 'primary' : 'default'} variant={view === 'steps' ? 'filled' : 'outlined'} onClick={() => setView('steps')} />
        <Chip size="small" clickable label="JSON" color={view === 'json' ? 'primary' : 'default'} variant={view === 'json' ? 'filled' : 'outlined'} onClick={() => setView('json')} />
      </Stack>

      {view === 'json' && (
        <Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, fontSize: '0.68rem' }}>
            Quick-insert action (added at the end):
          </Typography>
          <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {Object.keys(SNIPPETS).map((key) => (
              <Chip key={key} size="small" clickable disabled={disabled} variant="outlined" label={'+ ' + key} onClick={() => insert(key)} sx={{ height: 21, fontSize: '0.67rem' }} />
            ))}
          </Stack>
        </Box>
      )}

      {errors.length > 0 && (
        <Alert severity="error" sx={{ py: 0.5, fontSize: '0.72rem' }}>
          {errors.slice(0, 4).map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </Alert>
      )}

      {view === 'json' ? (
        <TextField
          multiline
          minRows={12}
          maxRows={26}
          fullWidth
          disabled={disabled}
          value={raw}
          onChange={(e) => onJson(e.target.value)}
          slotProps={{
            input: {
              sx: {
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: '0.71rem',
                lineHeight: 1.45,
                bgcolor: '#0F141A',
              },
            },
          }}
        />
      ) : (
        <Stack spacing={0.6}>
          {script.script.length === 0 && (
            <Typography variant="caption" color="text.secondary">
              Empty script. Switch to JSON to add steps.
            </Typography>
          )}
          {script.script.map((action, idx) => (
            <ScriptStepItem key={idx} action={action} index={idx} active={activeAction === action} />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
