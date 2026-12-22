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
  return (
    <Stack
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        minWidth: 24,
        height: 22,
        px: 0.5,
        borderRadius: 0.75,
        fontSize: 11,
        fontWeight: 700,
        color: 'primary.lighter',
        bgcolor: 'primary.darker',
      }}
    >
      {index + 1}
    </Stack>
  );
}

function Note({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <Typography variant="caption" sx={{ display: 'block', fontSize: '0.66rem', fontStyle: 'italic', color: 'info.light' }}>
      {text}
    </Typography>
  );
}

function OptionalChip() {
  return <Chip size="small" variant="outlined" label="optional" sx={{ height: 18, fontSize: '0.62rem' }} />;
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
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: '0.68rem',
        color: 'text.primary',
        bgcolor: 'rgba(145, 158, 171, 0.16)',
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
  return <Chip size="small" color="error" variant="outlined" label="fix" sx={{ height: 18, fontSize: '0.62rem' }} />;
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
    <Button
      size="small"
      startIcon={<AddRoundedIcon sx={{ fontSize: 15 }} />}
      onClick={(e) => editing.add(listPath, index, e.currentTarget)}
      sx={{
        alignSelf: 'flex-start',
        minHeight: 26,
        py: 0,
        px: 1,
        fontSize: '0.68rem',
        fontWeight: 600,
        color: 'text.secondary',
        border: '1px dashed',
        borderColor: 'divider',
        '& .MuiButton-startIcon': { mr: 0.4 },
      }}
    >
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
        bgcolor: active ? 'rgba(0, 167, 111, 0.12)' : 'background.default',
      }}
    >
      <StepHeader onClick={editing ? () => editing.toggle(path) : undefined} expanded={open}>
        <NumberBadge index={index} />
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.72rem' }}>
            {summarizeAction(action)}
          </Typography>
          <Note text={action.note} />
        </Stack>
        {broken && <NeedsFixingChip />}
        {action.optional && <OptionalChip />}
        <Chip size="small" variant="outlined" color={active ? 'primary' : 'default'} label={action.type} sx={{ height: 20, fontSize: '0.66rem' }} />
      </StepHeader>
      {open && <StepEditor action={action} path={path} siblings={siblings} />}
    </Box>
  );
}

type Lane = {
  /** The property of the step that holds this lane's steps. */
  key: 'then' | 'else' | 'steps';
  /** Shown as a tag above the lane's steps. */
  label: string;
  hint: string;
  color: string;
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
  accent,
  keyword,
  summary,
  lanes,
  footer,
}: Props & { accent: string; keyword: string; summary: ReactNode; lanes: Lane[]; footer?: ReactNode }) {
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
          <Typography variant="caption" sx={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.72rem', lineHeight: 1.7, color: 'text.primary' }}>
            <Box
              component="span"
              sx={{
                display: 'inline-block',
                mr: 0.75,
                px: 0.6,
                borderRadius: 0.5,
                fontSize: '0.62rem',
                fontWeight: 800,
                lineHeight: 1.6,
                letterSpacing: '0.06em',
                color: 'grey.900',
                bgcolor: accent,
              }}
            >
              {keyword}
            </Box>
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
          <Box key={lane.label} sx={{ pl: 0.75, borderLeft: 2, borderColor: alpha(lane.color, 0.6) }}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.6 }}>
              <Box
                sx={{
                  px: 0.6,
                  border: 1,
                  borderColor: alpha(lane.color, 0.6),
                  borderRadius: 0.5,
                  fontSize: '0.6rem',
                  fontWeight: 800,
                  lineHeight: 1.6,
                  letterSpacing: '0.06em',
                  color: lane.color,
                  bgcolor: alpha(lane.color, 0.1),
                }}
              >
                {lane.label}
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }}>
                {lane.hint} · {stepCount(lane.steps.length)}
              </Typography>
            </Stack>
            <Stack spacing={0.6}>
              {lane.steps.length === 0 && (
                <Typography variant="caption" color="text.disabled" sx={{ fontSize: '0.66rem', fontStyle: 'italic' }}>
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
  const { palette } = useTheme();
  const { condition } = action;
  const hasElse = Boolean(action.else?.length);
  const lanes: Lane[] = [{ key: 'then', label: 'THEN', hint: 'when it is true', color: palette.success.light, steps: action.then }];
  if (hasElse) lanes.push({ key: 'else', label: 'ELSE', hint: 'otherwise', color: palette.error.light, steps: action.else ?? [] });
  return (
    <ControlBlock
      action={action}
      index={index}
      path={path}
      siblings={siblings}
      activeAction={activeAction}
      accent={palette.warning.main}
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
  const { palette } = useTheme();
  return (
    <ControlBlock
      action={action}
      index={index}
      path={path}
      siblings={siblings}
      activeAction={activeAction}
      accent={palette.info.main}
      keyword="REPEAT"
      lanes={[{ key: 'steps', label: 'DO', hint: 'once per ' + (action.itemVar ?? 'item'), color: palette.info.light, steps: action.steps }]}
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
