import { useMemo, useRef } from 'react';
import { Box, Chip, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from '@mui/material';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
// The guide lives in guide.md at the project root, so the file on GitHub and the
// in-extension guide are always the same text.
import guideSource from '../../../guide.md?raw';
import Markdown, { parseMarkdown } from './Markdown';

interface GuideDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function GuideDialog({ open, onClose }: GuideDialogProps) {
  const blocks = useMemo(() => parseMarkdown(guideSource), []);
  const sections = useMemo(
    () => blocks.flatMap((b) => (b.kind === 'heading' && b.level === 2 ? [{ id: b.id, text: b.text }] : [])),
    [blocks],
  );
  const contentRef = useRef<HTMLDivElement | null>(null);

  const jumpTo = (id: string) => {
    contentRef.current?.querySelector('#' + CSS.escape(id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <Dialog open={open} onClose={onClose} fullScreen>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1, px: 1.5 }}>
        <MenuBookRoundedIcon color="primary" fontSize="small" />
        <Typography variant="subtitle1" component="span" sx={{ flex: 1 }}>
          Guide
        </Typography>
        <IconButton size="small" onClick={onClose} aria-label="Close the guide">
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers ref={contentRef} sx={{ px: 1.5, py: 1.5 }}>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mb: 1.5 }}>
          {sections.map((s) => (
            <Chip
              key={s.id}
              size="small"
              variant="outlined"
              label={s.text}
              onClick={() => jumpTo(s.id)}
              sx={{ height: 22, fontSize: '0.68rem' }}
            />
          ))}
        </Stack>
        <Box>
          <Markdown blocks={blocks} />
        </Box>
      </DialogContent>
    </Dialog>
  );
}
