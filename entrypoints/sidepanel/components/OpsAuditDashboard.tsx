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
import { computeAuditSummary, downloadCsv, downloadJson } from '../automation/darehopPresets';
import type { AuditGameRow, AuditStudioResult } from '../automation/types';

interface OpsAuditDashboardProps {
  studios: AuditStudioResult[];
  rows: AuditGameRow[];
}

type AuditFilter =
  | 'all'
  | 'missing'
  | 'in_review'
  | 'stuck'
  | 'no_cover'
  | 'check_issues';

export default function OpsAuditDashboard({ studios, rows }: OpsAuditDashboardProps) {
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [search, setSearch] = useState('');

  const summary = useMemo(() => computeAuditSummary(studios, rows), [studios, rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'missing' && (r.uploaded || r.dropped)) return false;
      if (filter === 'in_review' && r.latestVersionStatus !== 'in_review') return false;
      if (
        filter === 'stuck' &&
        !(r.uploaded && (!r.latestVersionId || r.latestVersionStatus === 'draft' || r.gameStatus === 'draft'))
      ) {
        return false;
      }
      if (filter === 'no_cover' && !(r.uploaded && !r.hasCover)) return false;
      if (
        filter === 'check_issues' &&
        !(r.checkResult === 'warnings' || r.checkResult === 'failed')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.expectedTitle.toLowerCase().includes(q) ||
        r.studioName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.latestVersionStatus ?? '').toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  const handleExportJson = () => {
    downloadJson(`flowpilot-ops-audit-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      summary,
      studios,
      rows,
    });
  };

  const handleExportCsv = () => {
    downloadCsv(
      `flowpilot-ops-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.map((r) => ({ ...r })),
    );
  };

  return (
    <Stack spacing={1.25}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0.75 }}>
        {[
          {
            label: 'Uploaded / Active',
            val: `${summary.uploadedActive} / ${summary.expectedActive || 104}`,
            color: 'primary.light',
          },
          { label: 'In Review', val: summary.inReview, color: 'success.light' },
          { label: 'Draft / Stuck', val: summary.draftOrNoBuild, color: 'warning.light' },
          { label: 'Missing Covers', val: summary.missingCovers, color: 'error.light' },
          {
            label: 'Checks P / W / F',
            val: `${summary.checksClean}/${summary.checksWarnings}/${summary.checksFailed}`,
            color: 'info.light',
          },
          {
            label: 'Studios OK / Err',
            val: `${summary.studiosChecked} / ${summary.studiosFailed}`,
            color: 'text.primary',
          },
        ].map((kpi) => (
          <Paper key={kpi.label} variant="outlined" sx={{ p: 0.75, textAlign: 'center', borderRadius: 1 }}>
            <Typography variant="subtitle2" sx={{ color: kpi.color, lineHeight: 1.2, fontSize: '0.82rem' }}>
              {kpi.val}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }}>
              {kpi.label}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Filter studio, game, status..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ '& .MuiInputBase-input': { py: 0.6, fontSize: '0.78rem' } }}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={rows.length === 0}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={handleExportJson}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem', flexShrink: 0 }}
        >
          JSON
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={rows.length === 0}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={handleExportCsv}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem', flexShrink: 0 }}
        >
          CSV
        </Button>
      </Stack>

      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {[
          { key: 'all', label: `All (${rows.length})` },
          { key: 'in_review', label: 'In Review' },
          { key: 'missing', label: 'Missing' },
          { key: 'stuck', label: 'Draft / Stuck' },
          { key: 'no_cover', label: 'No Cover' },
          { key: 'check_issues', label: 'Check Warn/Fail' },
        ].map((item) => (
          <Chip
            key={item.key}
            size="small"
            clickable
            label={item.label}
            color={filter === item.key ? 'primary' : 'default'}
            variant={filter === item.key ? 'filled' : 'outlined'}
            onClick={() => setFilter(item.key as AuditFilter)}
            sx={{ height: 22, fontSize: '0.67rem' }}
          />
        ))}
      </Stack>

      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{ maxHeight: 320, borderRadius: 1.25 }}
      >
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }}>Game / Studio</TableCell>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }}>Version</TableCell>
              <TableCell sx={{ fontSize: '0.7rem', py: 0.6, px: 1 }} align="right">
                Checks
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} sx={{ textAlign: 'center', py: 3 }}>
                  <Typography variant="caption" color="text.secondary">
                    {rows.length === 0
                      ? 'No audit data yet. Run Default #2 to inspect studio statuses.'
                      : 'No games match this filter.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((r, i) => (
                <TableRow key={`${r.studioIndex}-${r.expectedTitle}-${i}`} hover>
                  <TableCell sx={{ py: 0.6, px: 1 }}>
                    <Typography variant="caption" sx={{ display: 'block', lineHeight: 1.25, fontWeight: 700 }}>
                      {r.expectedTitle}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem', display: 'block' }}>
                      #{r.studioIndex} {r.studioName}
                      {r.uploaded && !r.hasCover ? ' · No cover' : ''}
                    </Typography>
                    {r.error && (
                      <Typography variant="caption" color="error.light" sx={{ fontSize: '0.65rem', display: 'block' }}>
                        {r.error}
                      </Typography>
                    )}
                    {r.previewUrl && (
                      <Link
                        href={r.previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        sx={{ fontSize: '0.65rem', display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
                      >
                        Preview <OpenInNewRoundedIcon sx={{ fontSize: 11 }} />
                      </Link>
                    )}
                  </TableCell>
                  <TableCell sx={{ py: 0.6, px: 1, verticalAlign: 'top' }}>
                    <Chip
                      size="small"
                      color={
                        !r.uploaded
                          ? 'default'
                          : r.latestVersionStatus === 'in_review' || r.latestVersionStatus === 'live'
                            ? 'success'
                            : 'warning'
                      }
                      variant="outlined"
                      label={r.uploaded ? r.latestVersionStatus || r.gameStatus || 'draft' : 'missing'}
                      sx={{ height: 20, fontSize: '0.65rem' }}
                    />
                  </TableCell>
                  <TableCell sx={{ py: 0.6, px: 1, verticalAlign: 'top' }} align="right">
                    <Chip
                      size="small"
                      color={
                        r.checkResult === 'clean'
                          ? 'success'
                          : r.checkResult === 'warnings'
                            ? 'warning'
                            : r.checkResult === 'failed'
                              ? 'error'
                              : 'default'
                      }
                      label={
                        r.checkResult === 'clean'
                          ? `pass (${r.checkPass})`
                          : r.checkResult === 'warnings'
                            ? `warn (${r.checkWarn})`
                            : r.checkResult === 'failed'
                              ? `fail (${r.checkFail})`
                              : r.checkResult
                      }
                      sx={{ height: 20, fontSize: '0.65rem' }}
                    />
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
