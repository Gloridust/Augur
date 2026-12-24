import { extendTheme } from '@mui/material/styles';

// Augur · Sky and ground
//
// An augur marked out a piece of sky and read it. The page is that: a band
// of sky on top (search, pins, what you probably want next), the ground
// below (what is open). The sky's colour follows the time of day — see
// styles.css; everything here is the ground.
//
//   - Cool haze and ink neutrals; coral is the mark, the primary action and
//     the current selection, nothing else.
//   - One family, the system sans. The Italiana wordmark is the exception.
//   - Lists sit on the ground without boxes; paper is for things that float
//     (menus, dialogs, fields).

const SANS =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", Helvetica, Arial, sans-serif';

const CORAL = '#B93C0A';
const CORAL_LIGHT = '#FBDCCB';
const CORAL_DARK = '#8F2D06';
const CORAL_ON_DARK = '#F08A62';

const LIGHT = {
  bg: '#E9EEF2',
  paper: '#FBFCFD',
  text: '#16202B',
  textSecondary: '#526071',
  divider: 'rgba(22, 32, 43, 0.10)',
  border: 'rgba(22, 32, 43, 0.14)',
  hover: 'rgba(22, 32, 43, 0.055)',
  selected: 'rgba(22, 32, 43, 0.09)',
};

const DARK = {
  bg: '#10171F',
  paper: '#1A232E',
  text: '#E7EDF3',
  textSecondary: '#9DABB9',
  divider: 'rgba(226, 236, 246, 0.10)',
  border: 'rgba(226, 236, 246, 0.15)',
  hover: 'rgba(226, 236, 246, 0.07)',
  selected: 'rgba(226, 236, 246, 0.12)',
};

export const theme = extendTheme({
  cssVarPrefix: 'mui',
  colorSchemes: {
    light: {
      palette: {
        primary: {
          main: CORAL,
          light: CORAL_LIGHT,
          dark: CORAL_DARK,
          contrastText: '#FFFFFF',
        },
        secondary: { main: '#3E5C76', contrastText: '#FFFFFF' },
        background: { default: LIGHT.bg, paper: LIGHT.paper },
        text: { primary: LIGHT.text, secondary: LIGHT.textSecondary },
        divider: LIGHT.divider,
        action: { hover: LIGHT.hover, selected: LIGHT.selected },
        warning: { main: '#B45309' },
        error: { main: '#B91C1C' },
        success: { main: '#15803D' },
      },
    },
    dark: {
      palette: {
        primary: {
          main: CORAL_ON_DARK,
          light: '#432113',
          dark: CORAL_LIGHT,
          contrastText: '#1B0E08',
        },
        secondary: { main: '#94B1C9', contrastText: '#10171F' },
        background: { default: DARK.bg, paper: DARK.paper },
        text: { primary: DARK.text, secondary: DARK.textSecondary },
        divider: DARK.divider,
        action: { hover: DARK.hover, selected: DARK.selected },
        warning: { main: '#FBBF24' },
        error: { main: '#F87171' },
        success: { main: '#34D399' },
      },
    },
  },
  // pill = 999 (buttons, fields) · 16 dialogs · 10 menus and tiles · 6 rows
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: SANS,
    h1: { fontSize: '1.625rem', fontWeight: 650, lineHeight: 1.2, letterSpacing: '-0.015em' },
    h2: { fontSize: '1.375rem', fontWeight: 650, lineHeight: 1.25, letterSpacing: '-0.01em' },
    h3: { fontSize: '1.125rem', fontWeight: 650, lineHeight: 1.3 },
    h4: { fontSize: '1.25rem', fontWeight: 600, letterSpacing: '-0.005em' },
    h5: { fontSize: '1.05rem', fontWeight: 600 },
    h6: { fontSize: '0.95rem', fontWeight: 600 },
    body1: { fontSize: '0.95rem', lineHeight: 1.55 },
    body2: { fontSize: '0.85rem', lineHeight: 1.5 },
    button: { textTransform: 'none', fontWeight: 500, letterSpacing: 0 },
    caption: { fontSize: '0.75rem', lineHeight: 1.4 },
  },
  components: {
    // Heading semantics: the greeting is the page's <h1>; section titles
    // (h6 style) are <h2>; card titles (subtitle1 style) are <h3>. MUI's
    // default maps both to <h6>, which gave screen readers a broken outline.
    MuiTypography: {
      defaultProps: {
        variantMapping: { h6: 'h2', subtitle1: 'h3', subtitle2: 'p' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 999,
          paddingInline: 16,
          paddingBlock: 6,
          minHeight: 32,
          fontWeight: 500,
          boxShadow: 'none',
          transition:
            'background-color 150ms ease, color 150ms ease, border-color 150ms ease',
          '&:hover': { boxShadow: 'none' },
        },
        outlined: ({ theme: t }) => ({
          borderColor: LIGHT.border,
          color: 'var(--mui-palette-text-primary)',
          '&:hover': {
            backgroundColor: LIGHT.hover,
            borderColor: LIGHT.border,
          },
          ...t.applyStyles('dark', {
            borderColor: DARK.border,
            '&:hover': {
              backgroundColor: DARK.hover,
              borderColor: DARK.border,
            },
          }),
        }),
        text: {
          color: 'var(--mui-palette-text-primary)',
          '&:hover': { backgroundColor: 'var(--mui-palette-action-hover)' },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          color: 'var(--mui-palette-text-primary)',
          '&:hover': { backgroundColor: 'var(--mui-palette-action-hover)' },
        },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: ({ theme: t }) => ({
          borderRadius: 12,
          backgroundImage: 'none',
          backgroundColor: LIGHT.paper,
          border: `1px solid ${LIGHT.border}`,
          boxShadow: 'none',
          transition: 'background-color 150ms ease, border-color 150ms ease',
          ...t.applyStyles('dark', {
            backgroundColor: DARK.paper,
            border: `1px solid ${DARK.border}`,
          }),
        }),
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'transparent' },
      styleOverrides: { root: { backgroundColor: 'var(--sky)', color: '#fff', boxShadow: 'none' } },
    },
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme: t }) => ({
          borderRadius: 16,
          backgroundImage: 'none',
          backgroundColor: LIGHT.paper,
          border: `1px solid ${LIGHT.border}`,
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.10)',
          ...t.applyStyles('dark', {
            backgroundColor: DARK.paper,
            border: `1px solid ${DARK.border}`,
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
          }),
        }),
      },
    },
    MuiMenu: {
      defaultProps: { slotProps: { list: { sx: { p: 0.5 } } } },
      styleOverrides: {
        paper: ({ theme: t }) => ({
          borderRadius: 10,
          backgroundImage: 'none',
          backgroundColor: LIGHT.paper,
          border: `1px solid ${LIGHT.border}`,
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
          ...t.applyStyles('dark', {
            backgroundColor: DARK.paper,
            border: `1px solid ${DARK.border}`,
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
          }),
        }),
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          marginInline: 4,
          marginBlock: 1,
          paddingInline: 10,
          paddingBlock: 6,
          borderRadius: 6,
          fontSize: '0.875rem',
          minHeight: 32,
          '&:hover': { backgroundColor: LIGHT.hover },
          '&.Mui-selected': {
            backgroundColor: 'rgba(185, 60, 10, 0.10)',
            color: CORAL,
            '&:hover': { backgroundColor: 'rgba(185, 60, 10, 0.16)' },
          },
          ...t.applyStyles('dark', {
            '&:hover': { backgroundColor: DARK.hover },
            '&.Mui-selected': {
              backgroundColor: 'rgba(240, 138, 98, 0.16)',
              color: CORAL_ON_DARK,
              '&:hover': { backgroundColor: 'rgba(240, 138, 98, 0.24)' },
            },
          }),
        }),
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: ({ theme: t }) => ({
          backgroundImage: 'none',
          backgroundColor: LIGHT.paper,
          border: `1px solid ${LIGHT.border}`,
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
          ...t.applyStyles('dark', {
            backgroundColor: DARK.paper,
            border: `1px solid ${DARK.border}`,
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
          }),
        }),
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          borderRadius: 6,
          backgroundColor: 'rgba(22, 32, 43, 0.92)',
          color: '#FBFCFD',
          fontSize: '0.75rem',
          paddingBlock: 5,
          paddingInline: 9,
        },
        arrow: { color: 'rgba(22, 32, 43, 0.92)' },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          borderRadius: 6,
          fontWeight: 500,
          fontSize: '0.75rem',
          height: 24,
          backgroundColor: 'rgba(22, 32, 43, 0.06)',
          color: 'var(--mui-palette-text-primary)',
          ...t.applyStyles('dark', {
            backgroundColor: 'rgba(226, 236, 246, 0.08)',
          }),
        }),
        outlined: ({ theme: t }) => ({
          backgroundColor: 'transparent',
          borderColor: LIGHT.border,
          ...t.applyStyles('dark', { borderColor: DARK.border }),
        }),
        filled: {
          // Coral chip for "selected" emphasis
        },
        colorPrimary: ({ theme: t }) => ({
          backgroundColor: 'rgba(185, 60, 10, 0.10)',
          color: CORAL,
          ...t.applyStyles('dark', {
            backgroundColor: 'rgba(240, 138, 98, 0.18)',
            color: CORAL_ON_DARK,
          }),
        }),
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          padding: 2,
          borderRadius: 8,
          backgroundColor: 'rgba(22, 32, 43, 0.05)',
          border: `1px solid ${LIGHT.border}`,
          ...t.applyStyles('dark', {
            backgroundColor: 'rgba(226, 236, 246, 0.05)',
            border: `1px solid ${DARK.border}`,
          }),
        }),
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          border: 'none !important',
          color: 'var(--mui-palette-text-secondary)',
          textTransform: 'none',
          fontWeight: 500,
          borderRadius: '6px !important',
          paddingInline: 10,
          paddingBlock: 4,
          fontSize: 12,
          minHeight: 0,
          '&.Mui-selected': {
            backgroundColor: '#FBFCFD',
            color: 'var(--mui-palette-text-primary)',
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.06)',
          },
          ...t.applyStyles('dark', {
            '&.Mui-selected': {
              backgroundColor: 'rgba(226, 236, 246, 0.10)',
              color: 'var(--mui-palette-text-primary)',
              boxShadow: 'none',
            },
          }),
        }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme: t }) => ({
          borderRadius: 10,
          backgroundColor: LIGHT.paper,
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: LIGHT.border,
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: 'rgba(22, 32, 43, 0.20)',
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: CORAL,
            borderWidth: 1,
          },
          ...t.applyStyles('dark', {
            backgroundColor: DARK.paper,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: DARK.border,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: 'rgba(226, 236, 246, 0.20)',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: CORAL_ON_DARK,
            },
          }),
        }),
      },
    },
    MuiSelect: {
      styleOverrides: {
        outlined: ({ theme: t }) => ({
          backgroundColor: LIGHT.paper,
          ...t.applyStyles('dark', { backgroundColor: DARK.paper }),
        }),
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          height: 2,
          borderRadius: 1,
          backgroundColor: 'var(--mui-palette-primary-main)',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          minHeight: 36,
          fontSize: '0.875rem',
          '&.Mui-selected': { color: 'var(--mui-palette-primary-main)' },
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 8 },
      },
    },
    MuiSnackbarContent: {
      styleOverrides: {
        root: { borderRadius: 999 },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: { borderRadius: 4, padding: 4 },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { backgroundColor: 'var(--mui-palette-action-selected)' },
        bar: { backgroundColor: 'var(--mui-palette-primary-main)' },
      },
    },
  },
});
