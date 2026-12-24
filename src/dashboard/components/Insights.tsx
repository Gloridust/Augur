import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Skeleton, Stack, Typography } from '@mui/material';
import type { InsightsBundle } from '../../ml/insights';
import { fetchInsights } from '../api/recommendations';
import { onForgotten } from '../liveRefresh';
import { clipSx } from './ui';

export function Insights() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<InsightsBundle | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      void fetchInsights().then((d) => {
        if (!cancelled) setData(d);
      });
    load();
    const off = onForgotten(load);
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  const dayLabels = useMemo(() => {
    const ref = new Date(2024, 0, 7); // a Sunday
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(ref);
      d.setDate(ref.getDate() + i);
      return fmt.format(d);
    });
  }, [i18n.language]);

  const heading = (
    <Typography variant="h3" component="h2">
      {t('sections.insights')}
    </Typography>
  );
  if (!data) {
    return (
      <Box component="section">
        {heading}
        <Skeleton variant="rounded" height={200} sx={{ mt: 2, borderRadius: '10px' }} />
      </Box>
    );
  }

  const max = Math.max(0, ...data.heatmap.matrix.flat());
  const longest = data.topDomains[0]?.totalMs ?? 0;

  return (
    <Box component="section">
      <Stack direction="row" alignItems="baseline" flexWrap="wrap" useFlexGap sx={{ columnGap: 1.5, mb: 2.5 }}>
        {heading}
        <Typography className="augur-num" sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('insights.totalFocus', { hours: (data.totals.focusMinutesLast30d / 60).toFixed(1) })}
          {' · '}
          {t('insights.distinctDomains', { count: data.totals.distinctDomains })}
        </Typography>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          columnGap: 6,
          rowGap: 4,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
        }}
      >
        <Box>
          <Typography component="h3" sx={{ fontSize: 13.5, fontWeight: 600, mb: 1.25 }}>
            {t('insights.heatmapTitle')}
          </Typography>
          <Box sx={{ overflowX: 'auto' }}>
            <Box
              role="figure"
              aria-label={t('insights.heatmapTitle')}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'auto repeat(24, minmax(14px, 1fr))',
                gap: '3px',
                minWidth: 520,
              }}
            >
              {dayLabels.map((label, dow) => (
                <Fragment key={label}>
                  <Typography variant="caption" sx={{ pr: 1, alignSelf: 'center', color: 'text.secondary' }}>
                    {label}
                  </Typography>
                  {data.heatmap.matrix[dow].map((v, h) => (
                    <Box
                      key={h}
                      title={`${label} ${h}:00 · ${t('duration.minutes', { count: Math.round(v) })}`}
                      sx={{
                        height: 20,
                        borderRadius: '3px',
                        backgroundColor:
                          v > 0 && max > 0
                            ? `color-mix(in srgb, var(--mui-palette-primary-main) ${Math.round(14 + 86 * (v / max))}%, transparent)`
                            : 'action.hover',
                      }}
                    />
                  ))}
                </Fragment>
              ))}
              <Box />
              {Array.from({ length: 24 }, (_, h) => (
                <Typography key={h} variant="caption" className="augur-num" sx={{ color: 'text.secondary' }}>
                  {h % 3 === 0 ? h : ''}
                </Typography>
              ))}
            </Box>
          </Box>
        </Box>

        <Box>
          <Typography component="h3" sx={{ fontSize: 13.5, fontWeight: 600, mb: 1.25 }}>
            {t('insights.topDomainsTitle')}
          </Typography>
          {data.topDomains.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('insights.empty')}
            </Typography>
          ) : (
            <Stack spacing={0.75}>
              {data.topDomains.map((row) => (
                <Box
                  key={row.domain}
                  sx={{ display: 'grid', gridTemplateColumns: '150px minmax(0, 1fr) auto', alignItems: 'center', gap: 1.5 }}
                >
                  <Typography title={row.domain} sx={{ fontSize: 13, ...clipSx }}>
                    {row.domain}
                  </Typography>
                  <Box
                    sx={{
                      height: 10,
                      borderRadius: '3px',
                      width: `${longest > 0 ? Math.max(1, (row.totalMs / longest) * 100) : 0}%`,
                      backgroundColor: 'var(--mui-palette-primary-main)',
                    }}
                  />
                  <Typography className="augur-num" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                    {t('duration.minutes', { count: Math.round(row.totalMs / 60_000) })}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  );
}
