import { useTranslation } from 'react-i18next';
import { AppBar, Box, IconButton, Stack, Toolbar, Tooltip, Typography } from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import SpaIcon from '@mui/icons-material/Spa';
import { setZen } from '../hooks/useZenMode';
import { AugurMark } from './AugurMark';
import { NavSearchBar } from './NavSearchBar';
import { AiAssistant } from './AiAssistant';
import { useAiAssistantPref, useAiCapability } from '../hooks/useGeminiHelpers';

interface Props {
  onOpenSettings: () => void;
}

export function AppHeader({ onOpenSettings }: Props) {
  const { t } = useTranslation();
  // Only surface the AI assistant when the on-device model is actually
  // reachable AND the user hasn't turned it off. On Edge/Firefox/Safari or
  // mainland-China Chrome (no Gemini Nano) the button never appears — no
  // dead-on-arrival affordance.
  const { available: aiAvailable } = useAiCapability();
  const [assistantEnabled] = useAiAssistantPref();
  return (
    <AppBar position="sticky" className="augur-sky">
      <Toolbar
        disableGutters
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'auto minmax(0, 1fr) auto', md: '1fr minmax(0, 640px) 1fr' },
          gap: { xs: 1, md: 3 },
          minHeight: { xs: 60, md: 68 },
          px: { xs: 2, sm: 3, md: 5 },
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1.25}>
          <Box sx={{ color: 'primary.main', display: 'flex' }}>
            <AugurMark size={28} />
          </Box>
          <Typography
            component="span"
            sx={{
              display: { xs: 'none', md: 'inline' },
              fontFamily: '"Italiana", "Iowan Old Style", Georgia, serif',
              fontSize: 27,
              lineHeight: 1,
              letterSpacing: '0.05em',
              userSelect: 'none',
            }}
          >
            Augur
          </Typography>
        </Stack>

        <NavSearchBar />

        <Stack direction="row" justifyContent="flex-end" spacing={0.5}>
          {aiAvailable && assistantEnabled && <AiAssistant />}
          <Tooltip title={t('launcher.zenEnter')}>
            <IconButton aria-label={t('launcher.zenEnter')} onClick={() => setZen(true)}>
              <SpaIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('actions.settings')}>
            <IconButton aria-label={t('actions.settings')} onClick={onOpenSettings}>
              <SettingsIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      </Toolbar>
    </AppBar>
  );
}
