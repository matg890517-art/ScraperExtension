import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { UploaderGameResult, UploaderOutcome } from '../automation/types';
import { downloadCsv, downloadJson } from '../automation/darehopPresets';

interface UploaderResultsPanelProps {
  results: UploaderGameResult[];
}

const OUTCOME_COLOR: Record<UploaderOutcome, 'success' | 'warning' | 'error' | 'info'> = {
  uploaded: 'success',
  skipped: 'warning',
  failed: 'error',
  dry_run: 'info',
};

export default function UploaderResultsPanel({ results }: UploaderResultsPanelProps) {
  const [filter, setFilter] = useState<'all' | UploaderOutcome>('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    return {
      total: results.length,
      uploaded: results.filter((r) => r.outcome === 'uploaded').length,
      skipped: results.filter((r) => r.outcome === 'skipped').length,
      failed: results.filter((r) => r.outcome === 'failed').length,
      dry_run: results.filter((r) => r.outcome === 'dry_run').length,
    };
  }, [results]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (filter !== 'all' && r.outcome !== filter) return false;
      if (!q) return true;
      return (
        r.gameTitle.toLowerCase().includes(q) ||
        r.studioName.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q)
      );
    });
  }, [results, filter, search]);

  const handleExportJson = () => {
    downloadJson(`flowpilot-upload-report-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      counts,
      results,
    });
  };

  const handleExportCsv = () => {
    downloadCsv(
      `flowpilot-upload-report-${new Date().toISOString().slice(0, 10)}.csv`,
      results.map((r) => ({ ...r })),
    );
  };

  return (
    <Stack spacing={1.25}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0.75 }}>
        {[
          { label: 'Uploaded', val: counts.uploaded, color: 'success.light' },
          { label: 'Skipped', val: counts.skipped, color: 'warning.light' },
          { label: 'Failed', val: counts.failed, color: 'error.light' },
          { label: 'Dry-Run', val: counts.dry_run, color: 'info.light' },
        ].map((kpi) => (
          <Paper key={kpi.label} variant="outlined" sx={{ p: 0.75, textAlign: 'center', borderRadius: 1 }}>
            <Typography variant="subtitle2" sx={{ color: kpi.color, lineHeight: 1.2 }}>
              {kpi.val}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem' }}>
              {kpi.label}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Filter studio, game, or note..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ '& .MuiInputBase-input': { py: 0.6, fontSize: '0.78rem' } }}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={results.length === 0}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={handleExportJson}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem', flexShrink: 0 }}
        >
          JSON
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={results.length === 0}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={handleExportCsv}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem', flexShrink: 0 }}
        >
          CSV
        </Button>
      </Stack>

      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {(['all', 'uploaded', 'skipped', 'failed', 'dry_run'] as const).map((key) => (
          <Chip
            key={key}
            size="small"
            clickable
            label={key === 'all' ? `All (${counts.total})` : key.replace('_', ' ')}
            color={filter === key ? 'primary' : 'default'}
            variant={filter === key ? 'filled' : 'outlined'}
            onClick={() => setFilter(key)}
            sx={{ height: 22, fontSize: '0.68rem' }}
          />
        ))}
      </Stack>

      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{ maxHeight: 340, borderRadius: 1.25 }}
      >
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }}>Game / Studio</TableCell>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }}>Status</TableCell>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }} align="right">
                Time
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} sx={{ textAlign: 'center', py: 3 }}>
                  <Typography variant="caption" color="text.secondary">
                    {results.length === 0
                      ? 'No upload results yet. Run Default #1 to see live status.'
                      : 'No rows match the current filter.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((r, i) => (
                <TableRow key={`${r.studioIndex}-${r.gameTitle}-${i}`} hover>
                  <TableCell sx={{ py: 0.6, px: 1 }}>
                    <Typography variant="caption" sx={{ display: 'block', lineHeight: 1.25, fontWeight: 700 }}>
                      {r.gameTitle}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem', display: 'block' }}>
                      #{r.studioIndex} {r.studioName}
                    </Typography>
                    <Typography
                      variant="caption"
                      color={r.outcome === 'failed' ? 'error.light' : 'text.secondary'}
                      sx={{ fontSize: '0.66rem', display: 'block', overflowWrap: 'anywhere' }}
                    >
                      {r.note}
                    </Typography>
                    {r.previewUrl && (
                      <Link
                        href={r.previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        sx={{ fontSize: '0.66rem', display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
                      >
                        Preview <OpenInNewRoundedIcon sx={{ fontSize: 11 }} />
                      </Link>
                    )}
                  </TableCell>
                  <TableCell sx={{ py: 0.6, px: 1, verticalAlign: 'top' }}>
                    <Chip
                      size="small"
                      color={OUTCOME_COLOR[r.outcome]}
                      label={r.outcome.replace('_', ' ')}
                      sx={{ height: 20, fontSize: '0.66rem' }}
                    />
                  </TableCell>
                  <TableCell sx={{ py: 0.6, px: 1, verticalAlign: 'top', whiteSpace: 'nowrap' }} align="right">
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                      {(r.elapsedMs / 1000).toFixed(1)}s
                    </Typography>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
