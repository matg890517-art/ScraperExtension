import { Chip, Stack, Typography } from '@mui/material';
import type { Action } from '../automation/types';

type ScriptStepItemProps = {
  action: Action;
  index: number;
  description: string;
  active?: boolean;
};

function summarizeAction(action: Action): string {
  switch (action.type) {
    case 'click':
    case 'waitFor':
      return action.text;
    case 'type':
      return `${action.text} ← "${action.value}"`;
    case 'wait':
      return `${action.ms} ms`;
    case 'navigate':
      return action.url;
    case 'clickSelector':
    case 'waitForSelector':
      return action.selector;
    case 'typeSelector':
      return `${action.selector} ← "${action.value}"`;
    case 'select':
      return `${action.target} = "${action.value}"`;
    case 'uploadFile':
      return `${action.selector} ← {{${action.fileVar}}}`;
    case 'httpRequest':
    case 'api':
      return `${action.method} ${action.url}${action.saveAs ? ` → ${action.saveAs}` : ''}`;
    case 'extract':
      return `${action.selector}${action.attribute ? `[@${action.attribute}]` : ''} → ${action.saveAs}`;
    case 'setVar':
      return `${action.name} = ${JSON.stringify(action.value)}`;
    case 'forEach':
    case 'loop':
      return `for ${action.itemVar ?? 'item'} of ${action.itemsVar} (${action.steps.length} steps)`;
    case 'if':
      return `if ${action.condition.var} ${action.condition.op} ${action.condition.value ?? ''} (${action.then.length} then)`;
    case 'log':
      return action.message;
  }
}

export default function ScriptStepItem({
  action,
  index,
  description,
  active = false,
}: ScriptStepItemProps) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        p: 1,
        border: 1,
        borderColor: active ? 'primary.main' : 'divider',
        borderRadius: 1,
        bgcolor: active ? 'rgba(0, 167, 111, 0.08)' : 'background.default',
      }}
    >
      <Stack
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          width: 24,
          height: 24,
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
        <Typography variant="caption" noWrap sx={{ fontWeight: 700 }}>
          {description}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.7rem' }}
        >
          {summarizeAction(action)}
        </Typography>
      </Stack>
      <Chip size="small" variant="outlined" label={action.type} sx={{ height: 20, fontSize: '0.68rem' }} />
    </Stack>
  );
}
