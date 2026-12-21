import { useEffect, useRef } from 'react';
import {
  Alert,
  Box,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import type { LogEntry, LogLevel } from '../automation/types';

interface LiveLogPanelProps {
  logs: LogEntry[];
  rateLimitSeconds: number;
  rateLimitContext: string;
  onClear: () => void;
}

const LEVEL_COLOR: Record<LogLevel, string> = {
  info: '#919EAB',
  success: '#77ED8B',
  warn: '#FFD666',
  error: '#FFAC82',
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function LiveLogPanel({
  logs,
  rateLimitSeconds,
  rateLimitContext,
  onClear,
}: LiveLogPanelProps) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [logs.length]);

  const handleCopy = () => {
    const text = logs
      .map((l) => `[${formatTime(l.ts)}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
  };

  return (
    <Stack spacing={1} sx={{ flex: 1, minHeight: 0 }}>
      {rateLimitSeconds > 0 && (
        <Alert
          severity="warning"
          icon={<HourglassTopRoundedIcon fontSize="small" />}
          sx={{ py: 0.5, fontSize: '0.75rem' }}
        >
          Rate limit backoff ({rateLimitContext}): resuming in{' '}
          <strong>{rateLimitSeconds}s</strong>
        </Alert>
      )}

      <Paper
        variant="outlined"
        sx={{
          flex: 1,
          minHeight: 220,
          maxHeight: 420,
          display: 'flex',
          flexDirection: 'column',
          bgcolor: '#0F141A',
          borderColor: 'divider',
          overflow: 'hidden',
        }}
      >
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 1.25,
            py: 0.5,
            borderBottom: 1,
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            Live Telemetry ({logs.length})
          </Typography>
          <Stack direction="row" spacing={0.25}>
            <Tooltip title="Copy logs">
              <span>
                <IconButton size="small" onClick={handleCopy} disabled={logs.length === 0}>
                  <ContentCopyRoundedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Clear logs">
              <span>
                <IconButton size="small" onClick={onClear} disabled={logs.length === 0}>
                  <DeleteSweepRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </Stack>

        <Box
          sx={{
            flex: 1,
            overflowY: 'auto',
            p: 1,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontSize: '0.72rem',
            lineHeight: 1.5,
          }}
        >
          {logs.length === 0 ? (
            <Typography variant="caption" color="text.disabled">
              No log entries yet. Start a run to stream live telemetry.
            </Typography>
          ) : (
            logs.map((entry) => (
              <Box key={entry.id} sx={{ display: 'flex', gap: 0.75, mb: 0.35 }}>
                <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                  {formatTime(entry.ts)}
                </Box>
                <Box
                  component="span"
                  sx={{
                    color: LEVEL_COLOR[entry.level],
                    overflowWrap: 'anywhere',
                  }}
                >
                  {entry.message}
                </Box>
              </Box>
            ))
          )}
          <div ref={endRef} />
        </Box>
      </Paper>
    </Stack>
  );
}
