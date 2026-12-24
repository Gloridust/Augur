import { useTranslation } from 'react-i18next';
import { Box, Typography } from '@mui/material';
import { MagicBall } from './MagicBall';
import { useUserName } from '../hooks/useUserName';

export function timeBucket(hour: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

export function Greeting() {
  const { t, i18n } = useTranslation();
  const name = useUserName();
  const now = new Date();
  const bucket = timeBucket(now.getHours());
  const dateFmt = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const greeting = name
    ? t(`greeting.${bucket}WithName`, {
        name,
        defaultValue: `${t(`greeting.${bucket}`)}, ${name}`,
      })
    : t(`greeting.${bucket}`);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
      <Box sx={{ color: 'primary.main', flexShrink: 0 }}>
        <MagicBall size={52} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h1" variant="h1">
          {greeting}
        </Typography>
        <Typography sx={{ mt: 0.25, fontSize: 13.5, color: 'text.secondary' }}>{dateFmt.format(now)}</Typography>
      </Box>
    </Box>
  );
}
