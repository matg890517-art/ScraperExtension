import type { ReactNode } from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import type { Action, Condition } from '../automation/types';

type Props = {
  action: Action;
  index: number;
  /** The step the engine is running right now, at any nesting depth. */
  activeAction?: Action | null;
};

type LoopAction = Extract<Action, { type: 'forEach' | 'loop' }>;
type IfAction = Extract<Action, { type: 'if' }>;

const OP_WORDS: Record<Condition['op'], string> = {
  exists: 'exists',
  notExists: 'does not exist',
  eq: '=',
  neq: '≠',
  contains: 'contains',
  notContains: 'does not contain',
  gt: '>',
  lt: '<',
  truthy: 'is true',
  falsy: 'is false',
};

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

/** An ordinary step: one action, one row. */
function StepRow({ action, index, active }: { action: Action; index: number; active: boolean }) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        p: 0.85,
        border: 1,
        borderColor: active ? 'primary.main' : 'divider',
        borderRadius: 1,
        bgcolor: active ? 'rgba(0, 167, 111, 0.12)' : 'background.default',
      }}
    >
      <NumberBadge index={index} />
      <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.72rem' }}>
          {summarizeAction(action)}
        </Typography>
        <Note text={action.note} />
      </Stack>
      {action.optional && <OptionalChip />}
      <Chip size="small" variant="outlined" color={active ? 'primary' : 'default'} label={action.type} sx={{ height: 20, fontSize: '0.66rem' }} />
    </Stack>
  );
}

type Lane = {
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
  activeAction,
  accent,
  keyword,
  summary,
  lanes,
}: Props & { accent: string; keyword: string; summary: ReactNode; lanes: Lane[] }) {
  const running = activeAction != null && (activeAction === action || lanes.some((lane) => containsAction(lane.steps, activeAction)));
  return (
    <Box
      sx={{
        border: 1,
        borderColor: alpha(accent, running ? 0.85 : 0.4),
        borderRadius: 1,
        overflow: 'hidden',
        bgcolor: alpha(accent, 0.04),
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', p: 0.85, bgcolor: alpha(accent, running ? 0.24 : 0.13) }}>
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
        {action.optional && <OptionalChip />}
      </Stack>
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
                <ScriptStepItem key={ci} action={child} index={ci} activeAction={activeAction} />
              ))}
            </Stack>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

function IfBlock({ action, index, activeAction }: Props & { action: IfAction }) {
  const { palette } = useTheme();
  const { condition } = action;
  const lanes: Lane[] = [{ label: 'THEN', hint: 'when it is true', color: palette.success.light, steps: action.then }];
  if (action.else?.length) lanes.push({ label: 'ELSE', hint: 'otherwise', color: palette.error.light, steps: action.else });
  return (
    <ControlBlock
      action={action}
      index={index}
      activeAction={activeAction}
      accent={palette.warning.main}
      keyword="IF"
      lanes={lanes}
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

function LoopBlock({ action, index, activeAction }: Props & { action: LoopAction }) {
  const { palette } = useTheme();
  return (
    <ControlBlock
      action={action}
      index={index}
      activeAction={activeAction}
      accent={palette.info.main}
      keyword="REPEAT"
      lanes={[{ label: 'DO', hint: 'once per ' + (action.itemVar ?? 'item'), color: palette.info.light, steps: action.steps }]}
      summary={
        <>
          for each <Token>{action.itemVar ?? 'item'}</Token> in <Token>{loopSource(action)}</Token>
        </>
      }
    />
  );
}

export default function ScriptStepItem({ action, index, activeAction = null }: Props) {
  if (action.type === 'if') return <IfBlock action={action} index={index} activeAction={activeAction} />;
  if (action.type === 'forEach' || action.type === 'loop') return <LoopBlock action={action} index={index} activeAction={activeAction} />;
  return <StepRow action={action} index={index} active={activeAction === action} />;
}
