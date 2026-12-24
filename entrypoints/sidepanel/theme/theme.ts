import type { CSSProperties } from 'react';
import { alpha, createTheme } from '@mui/material/styles';
import { controlHeight, fontMono, fontSize, radius } from './designTokens';

declare module '@mui/material/styles' {
  interface PaletteColor {
    lighter: string;
    darker: string;
  }

  interface SimplePaletteColorOptions {
    lighter?: string;
    darker?: string;
  }

  interface TypeBackground {
    /** Darker than the page: code, logs and the JSON editor. */
    sunken: string;
  }

  interface TypographyVariants {
    /** The monospace font, for sx: fontFamily: 'fontFamilyCode'. */
    fontFamilyCode: string;
    compact: CSSProperties;
    small: CSSProperties;
    hint: CSSProperties;
    micro: CSSProperties;
    code: CSSProperties;
  }

  interface TypographyVariantsOptions {
    fontFamilyCode?: string;
    compact?: CSSProperties;
    small?: CSSProperties;
    hint?: CSSProperties;
    micro?: CSSProperties;
    code?: CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    compact: true;
    small: true;
    hint: true;
    micro: true;
    code: true;
  }
}

declare module '@mui/material/Button' {
  interface ButtonPropsSizeOverrides {
    /** Smaller than "small": buttons inside a step or a lane. */
    dense: true;
  }

  interface ButtonPropsVariantOverrides {
    /** A quiet dashed outline, for "add something here". */
    dashed: true;
  }
}

declare module '@mui/material/Chip' {
  interface ChipPropsSizeOverrides {
    tiny: true;
  }

  interface ChipPropsVariantOverrides {
    /** A solid keyword tag: IF, REPEAT. */
    tag: true;
    /** A tinted, outlined tag that names a lane: THEN, ELSE, DO. */
    lane: true;
    /** The number of a step. */
    index: true;
  }
}

const palette = {
  mode: 'dark',
  primary: {
    lighter: '#C8FAD6',
    light: '#5BE49B',
    main: '#00A76F',
    dark: '#007867',
    darker: '#004B50',
    contrastText: '#FFFFFF',
  },
  secondary: {
    lighter: '#EFD6FF',
    light: '#C684FF',
    main: '#8E33FF',
    dark: '#5119B7',
    darker: '#27097A',
    contrastText: '#FFFFFF',
  },
  info: {
    lighter: '#CAFDF5',
    light: '#61F3F3',
    main: '#00B8D9',
    dark: '#006C9C',
    darker: '#003768',
    contrastText: '#FFFFFF',
  },
  success: {
    lighter: '#D3FCD2',
    light: '#77ED8B',
    main: '#22C55E',
    dark: '#118D57',
    darker: '#065E49',
    contrastText: '#FFFFFF',
  },
  warning: {
    lighter: '#FFF5CC',
    light: '#FFD666',
    main: '#FFAB00',
    dark: '#B76E00',
    darker: '#7A4100',
    contrastText: '#1C252E',
  },
  error: {
    lighter: '#FFE9D5',
    light: '#FFAC82',
    main: '#FF5630',
    dark: '#B71D18',
    darker: '#7A0916',
    contrastText: '#FFFFFF',
  },
  grey: {
    50: '#FCFDFD',
    100: '#F9FAFB',
    200: '#F4F6F8',
    300: '#DFE3E8',
    400: '#C4CDD5',
    500: '#919EAB',
    600: '#637381',
    700: '#454F5B',
    800: '#1C252E',
    900: '#141A21',
  },
  common: { black: '#000000', white: '#FFFFFF' },
  background: {
    default: '#141A21',
    paper: '#1C252E',
    sunken: '#0F141A',
  },
  text: {
    primary: '#F4F6F8',
    secondary: '#919EAB',
    disabled: '#637381',
  },
  divider: 'rgba(145, 158, 171, 0.20)',
  action: {
    hover: 'rgba(145, 158, 171, 0.08)',
    selected: 'rgba(145, 158, 171, 0.16)',
    focus: 'rgba(145, 158, 171, 0.24)',
    disabled: 'rgba(145, 158, 171, 0.48)',
    disabledBackground: 'rgba(145, 158, 171, 0.24)',
    hoverOpacity: 0.08,
    disabledOpacity: 0.48,
  },
} as const;

/** The colors a tag can take. */
const tones = ['primary', 'secondary', 'info', 'success', 'warning', 'error'] as const;

/** What the solid and the lane tag share: a small, tight, bold label. */
const tagShape = {
  height: controlHeight.tag,
  borderRadius: radius.sm,
  fontSize: fontSize.micro,
  fontWeight: 800,
  lineHeight: 1.6,
  letterSpacing: '0.06em',
  '& .MuiChip-label': { paddingLeft: 5, paddingRight: 5 },
};

const theme = createTheme({
  palette,
  typography: {
    fontFamily: '"Nunito Sans", Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontFamilyCode: fontMono,
    fontWeightLight: 300,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 700,
    h6: { fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.55, letterSpacing: '-0.02em' },
    subtitle1: { fontSize: '0.95rem', fontWeight: 600, lineHeight: 1.5 },
    subtitle2: { fontSize: '0.875rem', fontWeight: 600, lineHeight: 1.55 },
    body1: { fontSize: '0.875rem', lineHeight: 1.5 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.6 },
    caption: { fontSize: '0.75rem', lineHeight: 1.5 },
    button: { fontWeight: 700, textTransform: 'none' },
    // Below caption, for the narrow panel. Use them as <Typography variant="hint"> or sx={{ typography: 'hint' }}.
    compact: { fontSize: fontSize.compact, lineHeight: 1.6 },
    small: { fontSize: fontSize.small, lineHeight: 1.5 },
    hint: { fontSize: fontSize.hint, lineHeight: 1.5 },
    micro: { fontSize: fontSize.micro, lineHeight: 1.6, fontWeight: 800, letterSpacing: '0.06em' },
    code: { fontFamily: fontMono, fontSize: fontSize.small, lineHeight: 1.5 },
  },
  shape: { borderRadius: radius.md },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          minWidth: 320,
          colorScheme: 'dark',
          fontSynthesis: 'none',
          textRendering: 'optimizeLegibility',
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
        },
        body: {
          margin: 0,
          minWidth: 320,
          minHeight: '100vh',
        },
        '#root': {
          width: '100%',
          minHeight: '100vh',
        },
        '*': { boxSizing: 'border-box' },
        button: { fontFamily: 'inherit' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        // Three heights: 40 (default), 32 (small), 26 (dense). The padding is kept below each
        // height so that minHeight is what decides it, with or without a border or an icon.
        root: { minHeight: controlHeight.button, borderRadius: radius.md, padding: '6px 14px', fontSize: '0.8125rem' },
        contained: ({ theme }) => ({
          '&.MuiButton-containedPrimary:hover': { backgroundColor: theme.palette.primary.dark },
        }),
      },
      variants: [
        {
          props: { size: 'small' },
          style: { minHeight: controlHeight.buttonSmall, padding: '4px 10px', fontSize: '0.75rem' },
        },
        {
          props: { size: 'dense' },
          style: {
            minHeight: controlHeight.buttonDense,
            padding: '0 8px',
            fontSize: fontSize.small,
            '& .MuiButton-startIcon': { marginLeft: 0, marginRight: 3 },
            '& .MuiButton-startIcon > *:nth-of-type(1)': { fontSize: 15 },
          },
        },
        {
          props: { variant: 'dashed' },
          style: {
            fontWeight: 600,
            color: palette.text.secondary,
            border: '1px dashed ' + palette.divider,
            '&:hover': { color: palette.text.primary, borderColor: palette.text.secondary, backgroundColor: palette.action.hover },
          },
        },
      ],
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: 'none' },
        outlined: ({ theme }) => ({ borderColor: theme.palette.divider }),
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          height: controlHeight.chip,
          borderRadius: 7,
          fontWeight: 600,
          fontSize: fontSize.small,
          '& .MuiChip-label': { paddingLeft: 8, paddingRight: 8 },
        },
      },
      variants: [
        {
          props: { size: 'small' },
          style: { height: controlHeight.chipSmall, fontSize: fontSize.hint, '& .MuiChip-label': { paddingLeft: 7, paddingRight: 7 } },
        },
        {
          props: { size: 'tiny' },
          style: { height: controlHeight.chipTiny, fontSize: fontSize.micro },
        },
        { props: { variant: 'tag' }, style: { ...tagShape, color: palette.grey[900] } },
        ...tones.map((tone) => ({
          props: { variant: 'tag' as const, color: tone },
          style: { backgroundColor: palette[tone].main },
        })),
        { props: { variant: 'lane' }, style: { ...tagShape, border: '1px solid', backgroundColor: 'transparent' } },
        ...tones.map((tone) => ({
          props: { variant: 'lane' as const, color: tone },
          style: {
            color: palette[tone].light,
            borderColor: alpha(palette[tone].light, 0.6),
            backgroundColor: alpha(palette[tone].light, 0.1),
          },
        })),
        {
          props: { variant: 'index' },
          style: {
            flexShrink: 0,
            minWidth: 24,
            height: 22,
            borderRadius: 6,
            fontSize: fontSize.hint,
            fontWeight: 700,
            color: palette.primary.lighter,
            backgroundColor: palette.primary.darker,
            '& .MuiChip-label': { paddingLeft: 4, paddingRight: 4 },
          },
        },
      ],
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: radius.md,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: theme.palette.divider },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: theme.palette.text.secondary },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: theme.palette.primary.main },
          // size="small" fields are compact: smaller text and 6px above and below it.
          '&.MuiInputBase-sizeSmall': {
            fontSize: fontSize.compact,
            '& .MuiOutlinedInput-input': { paddingTop: 6, paddingBottom: 6 },
            '&.MuiInputBase-multiline': {
              paddingTop: 6,
              paddingBottom: 6,
              '& .MuiOutlinedInput-input': { paddingTop: 0, paddingBottom: 0 },
            },
          },
        }),
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          // Same size as the field's text, so the notch in the outline fits the label.
          '&.MuiInputLabel-sizeSmall': { fontSize: fontSize.compact },
          '&.MuiInputLabel-outlined.MuiInputLabel-sizeSmall:not(.MuiInputLabel-shrink)': {
            transform: 'translate(14px, 6px) scale(1)',
          },
        },
      },
    },
    MuiFormControlLabel: {
      styleOverrides: { label: { fontSize: '0.75rem' } },
    },
    MuiMenuItem: {
      styleOverrides: { root: { fontSize: fontSize.compact } },
    },
    MuiTabs: {
      styleOverrides: { root: { minHeight: controlHeight.tab } },
    },
    MuiTab: {
      styleOverrides: {
        root: { minHeight: controlHeight.tab, padding: '4px 12px', fontSize: '0.75rem' },
      },
    },
    MuiAlert: {
      styleOverrides: { root: { paddingTop: 4, paddingBottom: 4, fontSize: '0.75rem' } },
    },
    MuiTableCell: {
      styleOverrides: { sizeSmall: { padding: '5px 8px', fontSize: fontSize.small } },
    },
  },
});

export default theme;
