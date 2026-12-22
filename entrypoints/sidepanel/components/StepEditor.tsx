import { useContext, useState } from 'react';
import { Box, Button, FormControlLabel, IconButton, MenuItem, Stack, Switch, TextField, Tooltip, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import type { Action } from '../automation/types';
import { COMMON_FIELDS, STEP_FIELDS, STEP_HELP, nestedStepCount, pathKey, readField, writeField, type FieldDef, type StepPath } from '../automation/stepForms';
import { StepEditingContext } from './stepEditing';

type Props = {
  action: Action;
  path: StepPath;
  /** How many steps are in the same list, to know whether this one can move. */
  siblings: number;
};

const inputSx = { fontSize: '0.75rem' };
const labelSx = { fontSize: '0.8rem' };
const mono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function asText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** A list or object typed as JSON. It is applied only while it parses. */
function JsonField({ def, value, onChange }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const [draft, setDraft] = useState(() => (value === undefined ? '' : JSON.stringify(value, null, 1)));
  const [problem, setProblem] = useState('');
  return (
    <TextField
      size="small"
      fullWidth
      multiline
      maxRows={8}
      label={def.label}
      placeholder={def.placeholder}
      value={draft}
      error={Boolean(problem)}
      helperText={problem || undefined}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        if (!text.trim()) {
          setProblem('');
          onChange(undefined);
          return;
        }
        try {
          const parsed: unknown = JSON.parse(text);
          if (parsed === null || typeof parsed !== 'object') throw new Error('Write a list [...] or an object {...}.');
          setProblem('');
          onChange(parsed);
        } catch (err) {
          setProblem(err instanceof SyntaxError ? 'Not valid JSON yet.' : err instanceof Error ? err.message : 'Not valid JSON yet.');
        }
      }}
      slotProps={{ inputLabel: { shrink: true, sx: labelSx }, input: { sx: { ...inputSx, fontFamily: mono } } }}
    />
  );
}

/** Plain text, unless what is typed is a JSON list or object. */
function ValueField({ def, value, onChange }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const [draft, setDraft] = useState(() => asText(value));
  return (
    <TextField
      size="small"
      fullWidth
      multiline
      maxRows={6}
      label={def.label}
      placeholder={def.placeholder}
      value={draft}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const trimmed = text.trim();
        if (/^[[{]/.test(trimmed)) {
          try {
            onChange(JSON.parse(trimmed));
            return;
          } catch {
            // Still being typed: keep it as text for now.
          }
        }
        onChange(text);
      }}
      slotProps={{ inputLabel: { shrink: true, sx: labelSx }, input: { sx: inputSx } }}
    />
  );
}

function Field({ def, action, onChange }: { def: FieldDef; action: Action; onChange: (v: unknown) => void }) {
  const value = readField(action, def.key);
  const always = def.required || def.keep;

  if (def.kind === 'switch') {
    const fallback = def.on ?? false;
    const checked = typeof value === 'boolean' ? value : fallback;
    return (
      <FormControlLabel
        sx={{ ml: -0.5, mr: 0 }}
        slotProps={{ typography: { sx: { fontSize: '0.74rem' } } }}
        control={<Switch size="small" checked={checked} onChange={(_, on) => onChange(on === fallback ? undefined : on)} />}
        label={def.label}
      />
    );
  }

  if (def.kind === 'json') return <JsonField def={def} value={value} onChange={onChange} />;
  if (def.kind === 'value') return <ValueField def={def} value={value} onChange={onChange} />;

  if (def.kind === 'choice') {
    return (
      <TextField
        select
        size="small"
        fullWidth
        label={def.label}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value === '' && !always ? undefined : e.target.value)}
        slotProps={{ inputLabel: { shrink: true, sx: labelSx }, select: { displayEmpty: true, sx: inputSx } }}
      >
        {(def.options ?? []).map((o) => (
          <MenuItem key={o.value} value={o.value} dense sx={{ fontSize: '0.78rem' }}>
            {o.label}
          </MenuItem>
        ))}
      </TextField>
    );
  }

  if (def.kind === 'number') {
    return (
      <TextField
        size="small"
        fullWidth
        type="number"
        label={def.label}
        placeholder={def.placeholder}
        value={typeof value === 'number' ? String(value) : ''}
        onChange={(e) => {
          const text = e.target.value;
          if (text === '') onChange(always ? 0 : undefined);
          else if (Number.isFinite(Number(text))) onChange(Number(text));
        }}
        slotProps={{ inputLabel: { shrink: true, sx: labelSx }, input: { sx: inputSx } }}
      />
    );
  }

  const text = asText(value);
  const missing = Boolean(def.required) && text.trim() === '';
  return (
    <TextField
      size="small"
      fullWidth
      multiline={def.kind === 'long'}
      maxRows={def.kind === 'long' ? 6 : undefined}
      label={def.label}
      placeholder={def.placeholder}
      value={text}
      error={missing}
      helperText={missing ? 'Needed' : undefined}
      onChange={(e) => onChange(e.target.value === '' && !always ? undefined : e.target.value)}
      slotProps={{ inputLabel: { shrink: true, sx: labelSx }, input: { sx: inputSx } }}
    />
  );
}

/** The form under an open step: its fields, and the buttons that move, copy or delete it. */
export default function StepEditor({ action, path, siblings }: Props) {
  const editing = useContext(StepEditingContext);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!editing) return null;

  const index = Number(path[path.length - 1]);
  const listPath = path.slice(0, -1);
  const key = pathKey(path);
  const errors = editing.errorsByKey.get(key) ?? [];
  const inside = nestedStepCount(action);
  const fields = [...STEP_FIELDS[action.type], ...COMMON_FIELDS];

  const onDelete = () => {
    // A block takes its steps with it, so that needs a second click.
    if (inside > 0 && !confirmDelete) setConfirmDelete(true);
    else editing.remove(path);
  };

  return (
    <Stack spacing={1.1} sx={{ p: 1, borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
        <Box component="span" sx={{ fontFamily: mono, color: 'text.primary' }}>
          {action.type}
        </Box>
        {' · '}
        {STEP_HELP[action.type]}
      </Typography>

      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 1, rowGap: 1.25, alignItems: 'start' }}>
        {fields.map((def) => (
          <Box key={key + ':' + def.key} sx={{ gridColumn: def.half ? 'auto' : '1 / -1', minWidth: 0 }}>
            <Field def={def} action={action} onChange={(v) => editing.change(path, writeField(action, def.key, v))} />
          </Box>
        ))}
      </Box>

      {errors.length > 0 && (
        <Typography variant="caption" color="error.light" sx={{ fontSize: '0.7rem' }}>
          {errors.join(' ')}
        </Typography>
      )}

      <Stack direction="row" sx={{ alignItems: 'center', gap: 0.25 }}>
        <Tooltip title="Move up">
          <span>
            <IconButton size="small" aria-label="Move step up" disabled={index === 0} onClick={() => editing.move(path, -1)}>
              <ArrowUpwardRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Move down">
          <span>
            <IconButton size="small" aria-label="Move step down" disabled={index >= siblings - 1} onClick={() => editing.move(path, 1)}>
              <ArrowDownwardRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Duplicate">
          <IconButton size="small" aria-label="Duplicate step" onClick={() => editing.duplicate(path)}>
            <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title="Add a step below">
          <IconButton size="small" aria-label="Add a step below" onClick={(e) => editing.add(listPath, index + 1, e.currentTarget)}>
            <AddRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
        <Box sx={{ flex: 1 }} />
        {confirmDelete ? (
          <Button size="small" color="error" variant="outlined" onClick={onDelete} sx={{ minHeight: 28, py: 0, px: 1, fontSize: '0.7rem' }}>
            Delete with {inside} {inside === 1 ? 'step' : 'steps'} inside
          </Button>
        ) : (
          <Tooltip title="Delete">
            <IconButton size="small" color="error" aria-label="Delete step" onClick={onDelete}>
              <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        )}
        <Button size="small" variant="contained" onClick={() => editing.toggle(path)} sx={{ minHeight: 28, py: 0, px: 1.25, fontSize: '0.72rem' }}>
          Done
        </Button>
      </Stack>
    </Stack>
  );
}
