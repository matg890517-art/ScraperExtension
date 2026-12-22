import { browser } from 'wxt/browser';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import KeyboardRoundedIcon from '@mui/icons-material/KeyboardRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';

interface HotkeysDialogProps {
  open: boolean;
  onClose: () => void;
}

const GLOBAL_SHORTCUTS = [
  { keys: 'Ctrl+Shift+Y / ⌘+Shift+Y', label: 'Open FlowPilot sidepanel' },
  { keys: 'Alt+Shift+R', label: 'Run active preset or script (opens the sidepanel if closed)' },
  { keys: 'Alt+Shift+P', label: 'Pause / Resume active run' },
  { keys: 'Alt+Shift+S', label: 'Stop active run' },
];

const SIDEPANEL_SHORTCUTS = [
  { keys: 'Ctrl+Enter / ⌘+Enter', label: 'Run active preset or script' },
  { keys: 'Alt+P', label: 'Pause / Resume' },
  { keys: 'Esc or Alt+S', label: 'Stop active run' },
  { keys: 'Alt+1', label: 'Switch to preset #1 (New Game Uploader)' },
  { keys: 'Alt+2', label: 'Switch to preset #2 (New Version Uploader)' },
  { keys: 'Alt+3', label: 'Switch to preset #3 (Ops Reviewer)' },
  { keys: 'Alt+4', label: 'Switch to preset #4 (Build Review)' },
  { keys: 'Alt+5', label: 'Switch to the first custom script' },
  { keys: 'Alt+E', label: 'Export extracted data (or logs) as JSON' },
];

function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{ alignItems: 'center', justifyContent: 'space-between', py: 0.4 }}
    >
      <Typography variant="caption" color="text.primary">
        {label}
      </Typography>
      <Chip
        size="small"
        variant="outlined"
        label={keys}
        sx={{ fontFamily: 'fontFamilyCode', flexShrink: 0 }}
      />
    </Stack>
  );
}

export default function HotkeysDialog({ open, onClose }: HotkeysDialogProps) {
  const openChromeShortcuts = () => {
    try {
      browser.tabs?.create({ url: 'chrome://extensions/shortcuts' });
    } catch {
      // Fallback if chrome.tabs is unavailable
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.5 }}>
        <KeyboardRoundedIcon color="primary" fontSize="small" />
        <Typography variant="subtitle1" component="span">
          Keyboard Shortcuts
        </Typography>
      </DialogTitle>
      <DialogContent dividers sx={{ py: 1.5 }}>
        <Stack spacing={1.5}>
          <Box>
            <Typography
              variant="caption"
              
              color="primary.light"
              sx={{ display: 'block', mb: 0.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}
            >
              Global Chrome Commands
            </Typography>
            <Stack spacing={0.25}>
              {GLOBAL_SHORTCUTS.map((s) => (
                <ShortcutRow key={s.keys} keys={s.keys} label={s.label} />
              ))}
            </Stack>
          </Box>

          <Divider />

          <Box>
            <Typography
              variant="caption"
              
              color="info.light"
              sx={{ display: 'block', mb: 0.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}
            >
              Sidepanel Shortcuts
            </Typography>
            <Stack spacing={0.25}>
              {SIDEPANEL_SHORTCUTS.map((s) => (
                <ShortcutRow key={s.keys} keys={s.keys} label={s.label} />
              ))}
            </Stack>
            <Typography variant="hint" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
              Plain keys are ignored while typing in inputs, except Ctrl/⌘+Enter and Esc.
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 2, py: 1 }}>
        <Button
          size="small"
          variant="text"
          endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 14 }} />}
          onClick={openChromeShortcuts}
        >
          Customize in Chrome
        </Button>
        <Button size="small" variant="contained" onClick={onClose}>
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}
