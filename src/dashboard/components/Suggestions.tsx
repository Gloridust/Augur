import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, IconButton, LinearProgress, Skeleton, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import RefreshIcon from '@mui/icons-material/Refresh';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import type { OpenCandidate } from '../../shared/types';
import { openUrlViaSw, reportOpenFeedback } from '../api/recommendations';
import { onTabActivity, sharedOpenRecommendations } from '../liveRefresh';
import { useDataSummary } from '../hooks/useDataSummary';
import { usePins } from '../hooks/usePins';
import { clipSx, faviconFor, rowButtonSx, RowAction, Section, SiteIcon } from './ui';

const STRONG = 0.55;
const WARMUP_EVENTS = 50;

const gridSx = {
  display: 'grid',
  gap: 1,
  gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
} as const;

export function Suggestions() {
  const { t } = useTranslation();
  const [items, setItems] = useState<OpenCandidate[] | null>(null);
  const [loading, setLoading] = useState(true);
  const { summary } = useDataSummary();
  const { isPinned, add: pinAdd, remove: pinRemove } = usePins();

  const refresh = useCallback(async (fresh = true) => {
    setLoading(true);
    try {
      const data = await sharedOpenRecommendations({ fresh });
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // First load shares OracleHint's in-flight request.
    void refresh(false);
    // Refresh when the active tab changes — recommendations key off the
    // currently focused domain (co-occurrence, embedding similarity), so a
    // stale list right after the user switches contexts is misleading.
    return onTabActivity(() => void refresh(), { events: ['activated', 'updated'], delayMs: 800 });
  }, [refresh]);

  const onOpen = async (c: OpenCandidate) => {
    await reportOpenFeedback(c.domain, c.features, 'accepted');
    await openUrlViaSw(c.url);
    setItems((prev) => (prev ? prev.filter((p) => p.domain !== c.domain) : prev));
  };

  const onDismiss = async (c: OpenCandidate) => {
    await reportOpenFeedback(c.domain, c.features, 'dismissed');
    setItems((prev) => (prev ? prev.filter((p) => p.domain !== c.domain) : prev));
  };

  return (
    <Section
      title={t('sections.suggestions')}
      action={
        <IconButton size="small" aria-label={t('actions.refresh')} onClick={() => void refresh()} disabled={loading}>
          <RefreshIcon sx={{ fontSize: 18 }} />
        </IconButton>
      }
    >
      {items === null ? (
        <Box sx={gridSx}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} variant="rounded" height={56} sx={{ borderRadius: '10px', bgcolor: 'action.hover' }} />
          ))}
        </Box>
      ) : items.length === 0 ? (
        <Learning ready={summary?.recommendationsReady ?? false} events={summary?.eventCount ?? 0} />
      ) : (
        <Box sx={gridSx}>
          {items.map((c) => {
            const pinned = isPinned(c.url);
            const named = c.title && c.title !== c.domain;
            return (
              <Box
                key={c.domain}
                className="augur-row"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  height: 56,
                  pl: 1.25,
                  pr: 0.5,
                  borderRadius: '10px',
                  backgroundColor: 'background.paper',
                  border: '1px solid var(--mui-palette-divider)',
                  transition: 'border-color 120ms ease',
                  '&:hover': { borderColor: 'text.secondary' },
                }}
              >
                <Box component="button" type="button" onClick={() => void onOpen(c)} sx={{ ...rowButtonSx, height: '100%' }}>
                  <SiteIcon plate size={18} src={faviconFor(c.url)} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography component="span" sx={{ display: 'block', fontSize: 14, fontWeight: 600, lineHeight: 1.35, ...clipSx }}>
                      {c.title || c.domain}
                    </Typography>
                    {/* Why it's here, in one quiet line. */}
                    <Typography component="span" sx={{ display: 'block', fontSize: 12.5, lineHeight: 1.35, color: 'text.secondary', ...clipSx }}>
                      {[
                        named ? c.domain : null,
                        t(`reasons.${c.reason}`, { defaultValue: c.reason }),
                        c.score >= STRONG ? t('confidence.high') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                  </Box>
                </Box>
                <Box className="augur-actions" sx={{ display: 'flex', flexShrink: 0 }}>
                  <RowAction
                    label={pinned ? t('pins.unpin') : t('pins.pin')}
                    active={pinned}
                    onClick={() =>
                      void (pinned ? pinRemove(c.url) : pinAdd({ url: c.url, title: c.title || c.domain }))
                    }
                  >
                    {pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
                  </RowAction>
                  <RowAction label={t('actions.dismiss')} onClick={() => void onDismiss(c)}>
                    <CloseIcon />
                  </RowAction>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}
    </Section>
  );
}

function Learning({ ready, events }: { ready: boolean; events: number }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ maxWidth: 560, py: 0.5 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {ready ? t('suggestions.readyEmpty') : t('suggestions.warmup')}
      </Typography>
      {!ready && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1 }}>
          <LinearProgress
            variant="determinate"
            aria-label={t('learning.progress')}
            value={Math.min(100, (events / WARMUP_EVENTS) * 100)}
            sx={{ flex: 1, height: 4, borderRadius: 999, bgcolor: 'action.hover' }}
          />
          <Typography className="augur-num" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {t('learning.count', { current: events, target: WARMUP_EVENTS })}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
