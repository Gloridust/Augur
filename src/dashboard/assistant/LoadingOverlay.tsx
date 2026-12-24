// Covers the conversation while the model goes from disk to memory. The
// brand mark is the progress dial: its rays light up one by one.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Fade, LinearProgress, Typography } from '@mui/material';
import { loadProgress, useModelState } from './nano';

const RAYS = 48;
const LENGTHS = [1, 0.84, 0.92, 0.78, 0.96, 0.86, 0.8, 0.94, 0.88, 0.76];
const TIPS = 5;
const TIP_MS = 5_000;
// A warm model is ready within ~0.6 s; don't flash the cover for that.
const SHOW_AFTER_MS = 700;

export function LoadingOverlay() {
  const { t } = useTranslation();
  const { phase, loadStartedAt, expectedLoadMs, downloadPct } = useModelState();
  const busy = phase === 'loading' || phase === 'downloading';
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!busy) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(id);
  }, [busy]);

  const elapsed = Math.max(0, now - loadStartedAt);
  const downloading = phase === 'downloading';
  // While fading out after success the dial is full.
  const progress = downloading ? downloadPct / 100 : busy ? loadProgress(elapsed, expectedLoadMs) : 1;
  const left = Math.ceil((expectedLoadMs - elapsed) / 1000);
  const tip = Math.floor(elapsed / TIP_MS) % TIPS;

  return (
    <Fade in={busy && elapsed > SHOW_AFTER_MS} timeout={{ enter: 200, exit: 450 }} unmountOnExit>
      <Box
        role="status"
        sx={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          px: 4,
          backdropFilter: 'blur(14px) saturate(120%)',
          bgcolor: 'color-mix(in srgb, var(--mui-palette-background-paper) 72%, transparent)',
        }}
      >
        <Dial progress={progress} />
        <Typography sx={{ mt: 2, fontSize: 15, fontWeight: 600 }}>
          {downloading ? t('ai.load.downloading') : t('ai.load.title')}
        </Typography>
        <Typography className="augur-num" sx={{ mt: 0.5, fontSize: 12.5, color: 'text.secondary' }}>
          {downloading
            ? t('ai.load.downloadedPct', { progress: downloadPct })
            : left > 0
              ? t('ai.load.left', { count: left })
              : t('ai.load.slow')}
        </Typography>
        <LinearProgress
          variant={downloading && downloadPct === 0 ? 'indeterminate' : 'determinate'}
          value={progress * 100}
          aria-label={t('ai.load.title')}
          sx={{ mt: 1.75, width: '100%', maxWidth: 240, height: 4, borderRadius: 2 }}
        />
        <Fade key={tip} in timeout={500}>
          <Typography sx={{ mt: 2.25, minHeight: 36, maxWidth: 280, fontSize: 12.5, color: 'text.secondary' }}>
            {t(`ai.load.tip${tip + 1}`)}
          </Typography>
        </Fade>
      </Box>
    </Fade>
  );
}

function Dial({ progress }: { progress: number }) {
  const lit = progress * RAYS;
  return (
    <Box
      component="svg"
      viewBox="-16 -16 32 32"
      aria-hidden
      sx={{
        width: 76,
        height: 76,
        color: 'primary.main',
        animation: 'augur-dial 14s linear infinite',
        '@keyframes augur-dial': { to: { transform: 'rotate(360deg)' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        '& line': { transition: 'opacity 400ms ease, stroke-width 400ms ease' },
      }}
    >
      {Array.from({ length: RAYS }, (_, i) => (
        <line
          key={i}
          x2={13.5 * LENGTHS[i % LENGTHS.length]}
          transform={`rotate(${(i * 360) / RAYS - 90})`}
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth={i < lit ? 1.1 : 0.7}
          opacity={i < lit ? 0.95 : 0.18}
        />
      ))}
    </Box>
  );
}
