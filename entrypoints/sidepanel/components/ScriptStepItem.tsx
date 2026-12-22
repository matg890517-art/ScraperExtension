import { useContext, type ReactNode } from 'react';
import { Box, Button, ButtonBase, Chip, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { alpha, useTheme } from '@mui/material/styles';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import type { Action } from '../automation/types';
import { OP_WORDS, pathKey, type StepPath } from '../automation/stepForms';
import StepEditor from './StepEditor';
import { StepEditingContext } from './stepEditing';

type Props = {
  action: Action;
  index: number;
  /** Where the step is in the script. */
  path: StepPath;
  /** How many steps are in the same list. */
  siblings: number;
  /** The step the engine is running right now, at any nesting depth. */
  activeAction?: Action | null;
};

type LoopAction = Extract<Action, { type: 'forEach' | 'loop' }>;
type IfAction = Extract<Action, { type: 'if' }>;

export function summarizeAction(action: Action): string {
  switch (action.type) {
    case 'click':
    case 'waitFor':
      return action.text + (action.type === 'waitFor' && action.hidden ? ' (until gone)' : '');
    case 'type':
      return action.text + ' ← "' + action.value + '"';
    case 'wait':
      return action.ms + ' ms';
    case 'navigate':
      return action.url;
    case 'clickSelector':
    case 'waitForSelector':
      return action.selector;
    case 'typeSelector':
      return action.selector + ' ← "' + action.value + '"';
    case 'select':
      return (action.target ?? action.selector ?? '') + ' = "' + action.value + '"';
    case 'uploadFile':
      return (action.fileVar ? '{{' + action.fileVar + '}}' : (action.file ?? '')) + (action.selector ? ' → ' + action.selector : action.accept ? ' → ' + action.accept + ' input' : '');
    case 'scroll':
      return (action.to ?? (action.y != null ? action.y + 'px' : 'into view')) + (action.selector ? ' ' + action.selector : '') + (action.times && action.times > 1 ? ' ×' + action.times : '');
    case 'pressKey':
      return action.key + (action.selector ? ' on ' + action.selector : action.text ? ' on ' + action.text : '');
    case 'extract':
      return (action.selector ?? action.text ?? '') + (action.attribute ? '[@' + action.attribute + ']' : '') + ' → ' + action.saveAs;
    case 'extractAll':
      return action.selector + ' → ' + (action.saveAs ?? 'rows');
    case 'setVar':
      return action.name + ' = ' + JSON.stringify(action.value);
    case 'forEach':
    case 'loop':
      return 'for ' + (action.itemVar ?? 'item') + ' of ' + loopSource(action) + ' (' + action.steps.length + ' steps)';
    case 'if':
      return 'if ' + action.condition.var + ' ' + action.condition.op + (action.condition.value !== undefined ? ' ' + String(action.condition.value) : '');
    case 'ask':
      return action.question + (action.options?.length ? ' [' + action.options.join(' / ') + ']' : '');
    case 'log':
      return action.message;
  }
}

function loopSource(action: LoopAction): string {
  return action.source ?? action.itemsVar ?? (action.items ? action.items.length + ' listed items' : 'items');
}

function containsAction(steps: Action[], target: Action): boolean {
  return steps.some((step) => {
    if (step === target) return true;
    if (step.type === 'forEach' || step.type === 'loop') return containsAction(step.steps, target);
    if (step.type === 'if') return containsAction(step.then, target) || containsAction(step.else ?? [], target);
    return false;
  });
}

function stepCount(n: number): string {
  return n + (n === 1 ? ' step' : ' steps');
}

function NumberBadge({ index }: { index: number }) {
  return <Chip variant="index" label={index + 1} />;
}

function Note({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <Typography variant="hint" sx={{ display: 'block', fontStyle: 'italic', color: 'info.light' }}>
      {text}
    </Typography>
  );
}

function OptionalChip() {
  return <Chip size="tiny" variant="outlined" label="optional" />;
}

/** A variable name or value, set apart from the words around it. */
function Token({ children }: { children: ReactNode }) {
  return (
    <Box
      component="code"
      sx={{
        px: 0.5,
        py: '1px',
        borderRadius: 0.5,
        typography: 'hint',
        fontFamily: 'fontFamilyCode',
        color: 'text.primary',
        bgcolor: 'action.selected',
        overflowWrap: 'anywhere',
        boxDecorationBreak: 'clone',
        WebkitBoxDecorationBreak: 'clone',
      }}
    >
      {children}
    </Box>
  );
}

function NeedsFixingChip() {
  return <Chip size="tiny" color="error" variant="outlined" label="fix" />;
}

/** The line that shows a step. With editing on, clicking it opens or closes the step's form. */
function StepHeader({ onClick, expanded, sx, children }: { onClick?: () => void; expanded?: boolean; sx?: SxProps<Theme>; children: ReactNode }) {
  const layout = { display: 'flex', alignItems: 'center', gap: 1, p: 0.85 };
  if (!onClick) return <Box sx={[layout, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>;
  return (
    <ButtonBase
      component="div"
      onClick={onClick}
      aria-expanded={expanded}
      sx={[
        layout,
        { width: '100%', justifyContent: 'flex-start', textAlign: 'left', '&:hover': { filter: 'brightness(1.25)' }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 } },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </ButtonBase>
  );
}

function AddStepButton({ listPath, index, label = 'Add step' }: { listPath: StepPath; index: number; label?: string }) {
  const editing = useContext(StepEditingContext);
  if (!editing) return null;
  return (
    <Button variant="dashed" size="dense" startIcon={<AddRoundedIcon />} onClick={(e) => editing.add(listPath, index, e.currentTarget)} sx={{ alignSelf: 'flex-start' }}>
      {label}
    </Button>
  );
}

/** An ordinary step: one action, one row. */
function StepRow({ action, index, path, siblings, active }: Props & { active: boolean }) {
  const editing = useContext(StepEditingContext);
  const key = pathKey(path);
  const open = editing?.openKey === key;
  const broken = (editing?.errorsByKey.get(key)?.length ?? 0) > 0;
  return (
    <Box
      sx={{
        border: 1,
        borderColor: active ? 'primary.main' : broken ? 'error.main' : open ? 'text.secondary' : 'divider',
        borderRadius: 1,
        overflow: 'hidden',
        bgcolor: active ? (theme) => alpha(theme.palette.primary.main, 0.12) : 'background.default',
      }}
    >
      <StepHeader onClick={editing ? () => editing.toggle(path) : undefined} expanded={open}>
        <NumberBadge index={index} />
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography variant="small" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
            {summarizeAction(action)}
          </Typography>
          <Note text={action.note} />
        </Stack>
        {broken && <NeedsFixingChip />}
        {action.optional && <OptionalChip />}
        <Chip size="small" variant="outlined" color={active ? 'primary' : 'default'} label={action.type} />
      </StepHeader>
      {open && <StepEditor action={action} path={path} siblings={siblings} />}
    </Box>
  );
}

/** The theme colors a block or a lane can take. */
type Tone = 'info' | 'success' | 'warning' | 'error';

type Lane = {
  /** The property of the step that holds this lane's steps. */
  key: 'then' | 'else' | 'steps';
  /** Shown as a tag above the lane's steps. */
  label: string;
  hint: string;
  tone: Tone;
  steps: Action[];
};

/**
 * A step that holds other steps (a condition or a loop). It is drawn as a frame around the
 * steps it controls, so the branches read as part of the block and not as loose labels.
 */
function ControlBlock({
  action,
  index,
  path,
  siblings,
  activeAction,
  tone,
  keyword,
  summary,
  lanes,
  footer,
}: Props & { tone: Tone; keyword: string; summary: ReactNode; lanes: Lane[]; footer?: ReactNode }) {
  const { palette } = useTheme();
  const accent = palette[tone].main;
  const editing = useContext(StepEditingContext);
  const key = pathKey(path);
  const open = editing?.openKey === key;
  const broken = (editing?.errorsByKey.get(key)?.length ?? 0) > 0;
  const running = activeAction != null && (activeAction === action || lanes.some((lane) => containsAction(lane.steps, activeAction)));
  return (
    <Box
      sx={{
        border: 1,
        borderColor: broken ? 'error.main' : alpha(accent, running || open ? 0.85 : 0.4),
        borderRadius: 1,
        overflow: 'hidden',
        bgcolor: alpha(accent, 0.04),
      }}
    >
      <StepHeader onClick={editing ? () => editing.toggle(path) : undefined} expanded={open} sx={{ bgcolor: alpha(accent, running ? 0.24 : 0.13) }}>
        <NumberBadge index={index} />
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography variant="small" sx={{ display: 'block', overflowWrap: 'anywhere', lineHeight: 1.7, color: 'text.primary' }}>
            <Chip variant="tag" color={tone} label={keyword} sx={{ mr: 0.75 }} />
            {summary}
          </Typography>
          <Note text={action.note} />
        </Stack>
        {broken && <NeedsFixingChip />}
        {action.optional && <OptionalChip />}
      </StepHeader>
      {open && <StepEditor action={action} path={path} siblings={siblings} />}
      <Stack spacing={0.9} sx={{ pl: 0.75, pr: 0.6, py: 0.75 }}>
        {lanes.map((lane) => (
          <Box key={lane.label} sx={{ pl: 0.75, borderLeft: 2, borderColor: alpha(palette[lane.tone].light, 0.6) }}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.6 }}>
              <Chip variant="lane" color={lane.tone} label={lane.label} />
              <Typography variant="hint" color="text.secondary">
                {lane.hint} · {stepCount(lane.steps.length)}
              </Typography>
            </Stack>
            <Stack spacing={0.6}>
              {lane.steps.length === 0 && (
                <Typography variant="hint" color="text.disabled" sx={{ fontStyle: 'italic' }}>
                  Nothing to do here.
                </Typography>
              )}
              {lane.steps.map((child, ci) => (
                <ScriptStepItem key={ci} action={child} index={ci} path={[...path, lane.key, ci]} siblings={lane.steps.length} activeAction={activeAction} />
              ))}
              <AddStepButton listPath={[...path, lane.key]} index={lane.steps.length} />
            </Stack>
          </Box>
        ))}
        {footer}
      </Stack>
    </Box>
  );
}

function IfBlock({ action, index, path, siblings, activeAction }: Props & { action: IfAction }) {
  const { condition } = action;
  const hasElse = Boolean(action.else?.length);
  const lanes: Lane[] = [{ key: 'then', label: 'THEN', hint: 'when it is true', tone: 'success', steps: action.then }];
  if (hasElse) lanes.push({ key: 'else', label: 'ELSE', hint: 'otherwise', tone: 'error', steps: action.else ?? [] });
  return (
    <ControlBlock
      action={action}
      index={index}
      path={path}
      siblings={siblings}
      activeAction={activeAction}
      tone="warning"
      keyword="IF"
      lanes={lanes}
      footer={hasElse ? undefined : <AddStepButton listPath={[...path, 'else']} index={0} label="Add an ELSE branch" />}
      summary={
        <>
          <Token>{condition.var}</Token> {OP_WORDS[condition.op] ?? condition.op}
          {condition.value !== undefined && (
            <>
              {' '}
              <Token>{JSON.stringify(condition.value)}</Token>
            </>
          )}
        </>
      }
    />
  );
}

function LoopBlock({ action, index, path, siblings, activeAction }: Props & { action: LoopAction }) {
  return (
    <ControlBlock
      action={action}
      index={index}
      path={path}
      siblings={siblings}
      activeAction={activeAction}
      tone="info"
      keyword="REPEAT"
      lanes={[{ key: 'steps', label: 'DO', hint: 'once per ' + (action.itemVar ?? 'item'), tone: 'info', steps: action.steps }]}
      summary={
        <>
          for each <Token>{action.itemVar ?? 'item'}</Token> in <Token>{loopSource(action)}</Token>
        </>
      }
    />
  );
}

export default function ScriptStepItem({ action, index, path, siblings, activeAction = null }: Props) {
  if (action.type === 'if') return <IfBlock action={action} index={index} path={path} siblings={siblings} activeAction={activeAction} />;
  if (action.type === 'forEach' || action.type === 'loop') {
    return <LoopBlock action={action} index={index} path={path} siblings={siblings} activeAction={activeAction} />;
  }
  return <StepRow action={action} index={index} path={path} siblings={siblings} active={activeAction === action} />;
}
