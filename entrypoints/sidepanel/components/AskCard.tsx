import { useState } from 'react';
import { Button, Paper, Stack, TextField, Typography } from '@mui/material';
import type { AskRequest } from '../automation/types';

type Props = {
  request: AskRequest;
  onAnswer: (choice: string, text: string) => void;
};

/** What an "ask" step shows while the run waits: the question, a text box if it wants one, and the answers. */
export default function AskCard({ request, onAnswer }: Props) {
  const [text, setText] = useState('');
  /** The button that was pressed while it still needed some text. */
  const [missingFor, setMissingFor] = useState('');

  const pick = (choice: string) => {
    if (request.requireInputFor.includes(choice) && !text.trim()) {
      setMissingFor(choice);
      return;
    }
    onAnswer(choice, text.trim());
  };

  return (
    <Paper variant="outlined" role="group" aria-label="FlowPilot is waiting for you" sx={{ p: 1.25, borderColor: 'warning.main' }}>
      <Stack spacing={1.25}>
        <Typography variant="micro" sx={{ color: 'warning.light', textTransform: 'uppercase' }}>
          Waiting for you
        </Typography>
        <Typography variant="compact" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
          {request.question}
        </Typography>
        {request.input && (
          <TextField
            size="small"
            fullWidth
            multiline
            maxRows={6}
            autoFocus
            label={request.input}
            value={text}
            error={Boolean(missingFor)}
            helperText={missingFor ? 'Write something here before you choose "' + missingFor + '".' : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setMissingFor('');
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        )}
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
          {request.options.map((option, i) => (
            <Button key={option} size="small" variant={i === 0 ? 'contained' : 'outlined'} color={i === 0 ? 'primary' : 'inherit'} onClick={() => pick(option)}>
              {option}
            </Button>
          ))}
        </Stack>
      </Stack>
    </Paper>
  );
}
