// Pieces shared by the page's lists.
import type { ReactNode } from 'react';
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import PublicIcon from '@mui/icons-material/Public';

export function faviconFor(url: string | undefined, own?: string): string | undefined {
  if (own) return own;
  try {
    return url ? `https://www.google.com/s2/favicons?sz=64&domain=${new URL(url).hostname}` : undefined;
  } catch {
    return undefined;
  }
}

// `plate` puts the icon on white: in dark mode a black GitHub mark
// would disappear.
export function SiteIcon({ src, size = 16, plate = false }: { src?: string; size?: number; plate?: boolean }) {
  const icon = src ? (
    <Box
      component="img"
      src={src}
      alt=""
      loading="lazy"
      onError={(e: React.SyntheticEvent<HTMLImageElement>) => (e.currentTarget.style.visibility = 'hidden')}
      sx={{ width: size, height: size, borderRadius: '3px', display: 'block', flexShrink: 0 }}
    />
  ) : (
    <PublicIcon sx={{ fontSize: size, color: plate ? 'rgba(31, 30, 27, 0.62)' : 'text.disabled', display: 'block', flexShrink: 0 }} />
  );
  if (!plate) return icon;
  return (
    <Box sx={{ p: '5px', borderRadius: '7px', bgcolor: '#fff', flexShrink: 0 }}>
      {icon}
    </Box>
  );
}

export function Section({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box component="section">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ minHeight: 32, mb: 0.5 }}>
        <Typography variant="h6" noWrap>
          {title}
        </Typography>
        {note !== undefined && (
          <Typography className="augur-num" noWrap sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {note}
          </Typography>
        )}
        <Box sx={{ flex: 1 }} />
        {action}
      </Stack>
      {children}
    </Box>
  );
}

export const rowSx = {
  display: 'flex',
  alignItems: 'center',
  gap: 1.25,
  mx: -1,
  px: 1,
  minHeight: 32,
  borderRadius: '6px',
  transition: 'background-color 120ms ease',
  '&:hover': { backgroundColor: 'action.hover' },
} as const;

// The clickable body of a row: a real button, styled as text.
export const rowButtonSx = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 1.25,
  p: 0,
  py: 0.6,
  border: 0,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
} as const;

export const clipSx = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

type T = (key: string, options?: Record<string, unknown>) => string;

export function formatDuration(ms: number, t: T): string {
  if (ms < 60_000) return t('duration.seconds', { count: Math.round(ms / 1000) });
  if (ms < 60 * 60_000) return t('duration.minutes', { count: Math.round(ms / 60_000) });
  if (ms < 24 * 60 * 60_000) return t('duration.hours', { count: Math.round(ms / 3_600_000) });
  return t('duration.days', { count: Math.round(ms / 86_400_000) });
}

export function relativeTime(ts: number, locale: string): string {
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const min = (Date.now() - ts) / 60_000;
  if (min < 1) return fmt.format(0, 'minute');
  if (min < 60) return fmt.format(-Math.round(min), 'minute');
  if (min < 24 * 60) return fmt.format(-Math.round(min / 60), 'hour');
  return fmt.format(-Math.round(min / 60 / 24), 'day');
}

// One small button at the end of a row.
export function RowAction({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip title={label}>
      <IconButton
        size="small"
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        sx={{ p: 0.5, color: active ? 'primary.main' : 'text.secondary', '& svg': { fontSize: 16 } }}
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}
