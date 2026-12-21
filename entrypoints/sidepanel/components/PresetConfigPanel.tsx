import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import FolderOpenRoundedIcon from '@mui/icons-material/FolderOpenRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import {
  countExpectedGames,
  DAREHOP_STUDIOS,
  getStudiosInRange,
} from '../data/darehopCatalog';
import type { DareHopUploaderConfig } from '../automation/types';

interface PresetConfigPanelProps {
  mode: 'uploader' | 'auditor';
  config: DareHopUploaderConfig;
  onChange: (patch: Partial<DareHopUploaderConfig>) => void;
  persistSessionPw: boolean;
  onTogglePersistSessionPw: (enabled: boolean) => void;
  folderName: string;
  matchedFolderCount: number;
  onPickFolder?: () => void;
  disabled: boolean;
}

export default function PresetConfigPanel({
  mode,
  config,
  onChange,
  persistSessionPw,
  onTogglePersistSessionPw,
  folderName,
  matchedFolderCount,
  onPickFolder,
  disabled,
}: PresetConfigPanelProps) {
  const [showPw, setShowPw] = useState(false);

  const studiosInRange = getStudiosInRange(config.startStudio, config.endStudio);
  const counts = countExpectedGames(studiosInRange, config.includeDropped);

  const setRange = (startStudio: number, endStudio: number) => {
    onChange({ startStudio, endStudio });
  };

  return (
    <Stack spacing={1.5}>
      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
        <Stack spacing={1.25}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="subtitle2">Credentials (Runtime Only)</Typography>
            <Chip
              size="small"
              color={config.password ? 'success' : 'warning'}
              variant="outlined"
              label={config.password ? 'Ready' : 'Required'}
              sx={{ height: 20, fontSize: '0.68rem' }}
            />
          </Stack>

          <TextField
            size="small"
            fullWidth
            label="DareHop Studio Password"
            type={showPw ? 'text' : 'password'}
            value={config.password}
            disabled={disabled}
            onChange={(e) => onChange({ password: e.target.value })}
            placeholder="Shared studio account password"
            autoComplete="off"
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      edge="end"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? (
                        <VisibilityOffRoundedIcon fontSize="small" />
                      ) : (
                        <VisibilityRoundedIcon fontSize="small" />
                      )}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />

          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={persistSessionPw}
                disabled={disabled}
                onChange={(e) => onTogglePersistSessionPw(e.target.checked)}
              />
            }
            label={
              <Typography variant="caption" color="text.secondary">
                Keep password in browser session storage (cleared on browser close)
              </Typography>
            }
          />
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
        <Stack spacing={1.25}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="subtitle2">Studio Range</Typography>
            <Chip
              size="small"
              label={`${studiosInRange.length} studios · ${counts.total} games`}
              sx={{ height: 20, fontSize: '0.68rem' }}
            />
          </Stack>

          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              label="Start #"
              type="number"
              value={config.startStudio}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  startStudio: Math.max(1, Math.min(DAREHOP_STUDIOS.length, Number(e.target.value) || 1)),
                })
              }
              slotProps={{ htmlInput: { min: 1, max: DAREHOP_STUDIOS.length } }}
              sx={{ flex: 1 }}
            />
            <TextField
              size="small"
              label="End #"
              type="number"
              value={config.endStudio}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  endStudio: Math.max(1, Math.min(DAREHOP_STUDIOS.length, Number(e.target.value) || 71)),
                })
              }
              slotProps={{ htmlInput: { min: 1, max: DAREHOP_STUDIOS.length } }}
              sx={{ flex: 1 }}
            />
          </Stack>

          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <Chip
              size="small"
              clickable
              disabled={disabled}
              color={config.startStudio === 1 && config.endStudio === 71 ? 'primary' : 'default'}
              variant={config.startStudio === 1 && config.endStudio === 71 ? 'filled' : 'outlined'}
              label="All 1–71"
              onClick={() => setRange(1, 71)}
            />
            <Chip
              size="small"
              clickable
              disabled={disabled}
              color={config.startStudio === 1 && config.endStudio === 33 ? 'primary' : 'default'}
              variant={config.startStudio === 1 && config.endStudio === 33 ? 'filled' : 'outlined'}
              label="Part 1 (1–33)"
              onClick={() => setRange(1, 33)}
            />
            <Chip
              size="small"
              clickable
              disabled={disabled}
              color={config.startStudio === 34 && config.endStudio === 71 ? 'primary' : 'default'}
              variant={config.startStudio === 34 && config.endStudio === 71 ? 'filled' : 'outlined'}
              label="Part 2 (34–71)"
              onClick={() => setRange(34, 71)}
            />
          </Stack>

          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={config.includeDropped}
                disabled={disabled}
                onChange={(e) => onChange({ includeDropped: e.target.checked })}
              />
            }
            label={
              <Typography variant="caption" color="text.secondary">
                Include 5 dropped/missing games ({counts.active} active / {counts.dropped} dropped in range)
              </Typography>
            }
          />
        </Stack>
      </Paper>

      {mode === 'uploader' && (
        <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
          <Stack spacing={1}>
            <Typography variant="subtitle2">Local Builds & Upload Options</Typography>

            <Button
              variant="outlined"
              fullWidth
              size="small"
              disabled={disabled}
              startIcon={<FolderOpenRoundedIcon />}
              onClick={onPickFolder}
              sx={{ minHeight: 36 }}
            >
              {folderName ? `Folder: ${folderName}` : 'Pick Local Folder (production-upload-104)'}
            </Button>

            {folderName ? (
              <Alert
                severity="success"
                icon={<CheckCircleOutlineRoundedIcon fontSize="small" />}
                sx={{ py: 0.25, fontSize: '0.73rem' }}
              >
                Indexed <strong>{matchedFolderCount}</strong> game subfolders from{' '}
                <code>{folderName}</code>.
              </Alert>
            ) : (
              <Typography variant="caption" color="text.secondary">
                Select your local folder containing <code>&lt;Game Title&gt; 1.1.0</code> subfolders
                (README.md, cover.png, and build .zip).
              </Typography>
            )}

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, pt: 0.5 }}>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={config.uploadCover}
                    disabled={disabled}
                    onChange={(e) => onChange({ uploadCover: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Upload cover.png</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={config.fullMetadata}
                    disabled={disabled}
                    onChange={(e) => onChange({ fullMetadata: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Full README metadata (description, controls, tags)</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={config.skipAlreadySubmitted}
                    disabled={disabled}
                    onChange={(e) => onChange({ skipAlreadySubmitted: e.target.checked })}
                  />
                }
                label={<Typography variant="caption">Skip already submitted games (in_review / approved)</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    color="warning"
                    checked={config.dryRun}
                    disabled={disabled}
                    onChange={(e) => onChange({ dryRun: e.target.checked })}
                  />
                }
                label={
                  <Typography variant="caption" color={config.dryRun ? 'warning.light' : 'text.primary'}>
                    Dry-Run (validate local folders & READMEs without API writes)
                  </Typography>
                }
              />
            </Box>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
