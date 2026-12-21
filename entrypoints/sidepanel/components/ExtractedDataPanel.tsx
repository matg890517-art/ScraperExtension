import { useMemo, useState } from 'react';
import {
  Button,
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
import { downloadCsv, downloadJson } from '../automation/engine';
import type { DataRow } from '../automation/types';

export default function ExtractedDataPanel({ rows }: { rows: DataRow[] }) {
  const [search, setSearch] = useState('');
  const columns = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => Object.keys(r).forEach((k) => set.add(k)));
    return Array.from(set);
  }, [rows]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [rows, search]);
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <TextField
          size="small"
          fullWidth
          placeholder={'Filter ' + rows.length + ' rows...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ '& .MuiInputBase-input': { py: 0.6, fontSize: '0.78rem' } }}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={!rows.length}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={() => downloadJson('flowpilot-data-' + stamp() + '.json', rows)}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem' }}
        >
          JSON
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={!rows.length}
          startIcon={<DownloadRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={() => downloadCsv('flowpilot-data-' + stamp() + '.csv', rows)}
          sx={{ minHeight: 32, px: 1, fontSize: '0.72rem' }}
        >
          CSV
        </Button>
      </Stack>
      <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 460, borderRadius: 1.25 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {columns.length === 0 ? (
                <TableCell sx={{ fontSize: '0.7rem' }}>Extracted Data</TableCell>
              ) : (
                columns.map((c) => (
                  <TableCell key={c} sx={{ fontSize: '0.7rem', py: 0.6, px: 1, whiteSpace: 'nowrap' }}>
                    {c}
                  </TableCell>
                ))
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={Math.max(1, columns.length)} sx={{ textAlign: 'center', py: 3 }}>
                  <Typography variant="caption" color="text.secondary">
                    {rows.length === 0
                      ? 'Nothing extracted yet. extract / extractAll steps fill this table.'
                      : 'No rows match the filter.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((r, i) => (
                <TableRow key={i} hover>
                  {columns.map((c) => (
                    <TableCell key={c} sx={{ fontSize: '0.7rem', py: 0.5, px: 1, maxWidth: 220, overflowWrap: 'anywhere' }}>
                      {String(r[c] ?? '')}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
