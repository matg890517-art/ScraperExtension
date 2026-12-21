import { Chip, Stack, Typography } from '@mui/material';
import type { Action } from '../automation/types';

type Props = {
  action: Action;
  index: number;
  depth?: number;
  active?: boolean;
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
      return 'for ' + (action.itemVar ?? 'item') + ' of ' + (action.source ?? action.itemsVar ?? 'items') + ' (' + action.steps.length + ' steps)';
    case 'if':
      return 'if ' + action.condition.var + ' ' + action.condition.op + (action.condition.value !== undefined ? ' ' + String(action.condition.value) : '');
    case 'log':
      return action.message;
  }
}

function StepRow({ action, index, depth = 0, active = false }: Props) {
  const nested: Array<{ label: string; steps: Action[] }> = [];
  if (action.type === 'forEach' || action.type === 'loop') nested.push({ label: '', steps: action.steps });
  if (action.type === 'if') {
    nested.push({ label: 'then', steps: action.then });
    if (action.else?.length) nested.push({ label: 'else', steps: action.else });
  }
  return (
    <>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          alignItems: 'center',
          p: 0.85,
          ml: depth * 1.5,
          border: 1,
          borderColor: active ? 'primary.main' : 'divider',
          borderRadius: 1,
          bgcolor: active ? 'rgba(0, 167, 111, 0.12)' : 'background.default',
        }}
      >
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
        <Stack sx={{ flex: 1, minWidth: 0 }} spacing={0}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.72rem' }}
          >
            {summarizeAction(action)}
          </Typography>
          {action.note && (
            <Typography variant="caption" sx={{ display: 'block', fontSize: '0.66rem', fontStyle: 'italic', color: 'info.light' }}>
              {action.note}
            </Typography>
          )}
        </Stack>
        {action.optional && <Chip size="small" variant="outlined" label="optional" sx={{ height: 18, fontSize: '0.62rem' }} />}
        <Chip size="small" variant="outlined" color={active ? 'primary' : 'default'} label={action.type} sx={{ height: 20, fontSize: '0.66rem' }} />
      </Stack>
      {nested.map((group, gi) => (
        <Stack key={gi} spacing={0.6}>
          {group.label && (
            <Typography variant="caption" color="text.secondary" sx={{ ml: (depth + 1) * 1.5, fontSize: '0.66rem' }}>
              {group.label}
            </Typography>
          )}
          {group.steps.map((child, ci) => (
            <StepRow key={ci} action={child} index={ci} depth={depth + 1} />
          ))}
        </Stack>
      ))}
    </>
  );
}

export default StepRow;
