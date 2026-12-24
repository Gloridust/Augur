import { useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import SpaIcon from '@mui/icons-material/Spa';
import { AugurMark } from './components/AugurMark';
import { NavSearchBar } from './components/NavSearchBar';
import { useZenMode } from './hooks/useZenMode';
import { AppHeader } from './components/AppHeader';
import { Greeting, timeBucket } from './components/Greeting';
import { InlineCleanupCard } from './components/InlineCleanupCard';
import { TabWall } from './components/TabWall';
import { Suggestions } from './components/Suggestions';
import { StashSection } from './components/StashSection';
import { WorkspacesSection } from './components/WorkspacesSection';
import { TodayRecap } from './components/TodayRecap';
import { PinsRow } from './components/PinsRow';
import { Insights } from './components/Insights';
import { Onboarding } from './components/Onboarding';
import { OracleHint } from './components/OracleHint';
import { SettingsDialog } from './components/SettingsDialog';
import { Toaster } from './components/Toaster';

// The sky keeps up with a dashboard left open all day.
function useSky() {
  useLayoutEffect(() => {
    const paint = () => (document.documentElement.dataset.sky = timeBucket(new Date().getHours()));
    paint();
    document.addEventListener('visibilitychange', paint);
    return () => document.removeEventListener('visibilitychange', paint);
  }, []);
}

const GUTTER = { xs: 2, sm: 3, md: 5 };

export default function App() {
  useSky();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zen, setZen] = useZenMode();
  const { t } = useTranslation();

  if (zen) {
    // Zen: the brand and the launcher, nothing else to glance at.
    return (
      <Box className="augur-sky" sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5, p: { xs: 1, md: 2 } }}>
          <Tooltip title={t('launcher.zenExit')}>
            <IconButton aria-label={t('launcher.zenExit')} onClick={() => setZen(false)}>
              <SpaIcon sx={{ color: 'primary.main' }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('actions.settings')}>
            <IconButton aria-label={t('actions.settings')} onClick={() => setSettingsOpen(true)}>
              <SettingsIcon />
            </IconButton>
          </Tooltip>
        </Box>
        <Stack
          alignItems="center"
          spacing={{ xs: 3, md: 4 }}
          sx={{ flex: 1, justifyContent: 'center', px: 2, pb: '18vh' }}
        >
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ color: 'primary.main', display: 'flex' }}>
              <AugurMark size={40} />
            </Box>
            <Typography
              component="h1"
              sx={{ fontFamily: '"Italiana", "Iowan Old Style", Georgia, serif', fontSize: { xs: 40, md: 52 }, lineHeight: 1, letterSpacing: '0.04em' }}
            >
              Augur
            </Typography>
          </Stack>
          <NavSearchBar variant="hero" />
        </Stack>
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <Toaster />
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: 'background.default' }}>
      <AppHeader onOpenSettings={() => setSettingsOpen(true)} />

      <Box className="augur-sky" sx={{ px: GUTTER, pt: { xs: 1, md: 1.5 }, pb: { xs: 3, md: 3.5 } }}>
        <Stack spacing={2.5} sx={{ maxWidth: 1800, mx: 'auto' }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={1.5}
          >
            <Greeting />
            <TodayRecap />
          </Stack>
          <PinsRow />
          <Suggestions />
        </Stack>
      </Box>

      <Box sx={{ px: GUTTER, py: { xs: 3, md: 4 }, maxWidth: 1880, mx: 'auto' }}>
        <Box
          sx={{
            display: 'grid',
            columnGap: { lg: 6 },
            rowGap: 5,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 320px' },
            alignItems: 'start',
          }}
        >
          <TabWall />
          <Stack component="aside" spacing={4}>
            <InlineCleanupCard />
            <WorkspacesSection />
            <StashSection />
          </Stack>
          <Box sx={{ gridColumn: '1 / -1', pt: 4, borderTop: '1px solid', borderColor: 'divider' }}>
            <Insights />
          </Box>
        </Box>
      </Box>

      <Onboarding />
      <OracleHint />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Toaster />
    </Box>
  );
}
