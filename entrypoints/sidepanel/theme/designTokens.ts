// The sizes the theme is built from. Components do not import this file: they ask the
// theme for a size or a variant (size="dense", variant="hint", ...), and the theme reads
// the numbers from here.

export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  round: 9999,
} as const;

/** Text sizes below the standard MUI ones, for a narrow side panel. */
export const fontSize = {
  /** Text in fields, menus and long reading text. */
  compact: '0.8rem',
  /** Dense text: step summaries, table cells, logs. */
  small: '0.72rem',
  /** Secondary text: notes, hints, small chips. */
  hint: '0.68rem',
  /** Tags and the smallest chips. */
  micro: '0.62rem',
} as const;

export const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

/** Heights of controls, in px. */
export const controlHeight = {
  button: 40,
  buttonSmall: 32,
  buttonDense: 26,
  chip: 25,
  chipSmall: 22,
  chipTiny: 18,
  tag: 16,
  tab: 34,
} as const;
