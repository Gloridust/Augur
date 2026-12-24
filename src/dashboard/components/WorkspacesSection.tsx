import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SaveIcon from '@mui/icons-material/Save';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import {
  suggestWorkspaceName,
  useGeminiHelpersPref,
} from '../hooks/useGeminiHelpers';
import { extractDomain } from '../../shared/db';
import type { Workspace, WorkspaceTab } from '../../shared/types';
import {
  deleteWorkspaceById,
  listWorkspaces,
  renameWorkspace,
  restoreWorkspace,
  saveWorkspace,
  updateWorkspaceTabs,
} from '../api/recommendations';
import { useTabs } from '../hooks/useTabs';
import { toast } from './Toaster';
import { clipSx, faviconFor, relativeTime, RowAction, rowButtonSx, rowSx, Section, SiteIcon } from './ui';

// Saved from somewhere else on the page (the assistant).
const CHANGED = 'augur:workspaces-changed';
export function notifyWorkspacesChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

export function tabsFromCurrent(tabs: chrome.tabs.Tab[]): WorkspaceTab[] {
  return tabs
    .filter((t) => !!t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('chrome-extension://'))
    .map((t) => ({
      url: t.url ?? '',
      title: t.title ?? '',
      favIconUrl: t.favIconUrl,
      pinned: !!t.pinned,
    }));
}

interface SaveDialogProps {
  open: boolean;
  onClose: () => void;
  defaultName: string;
  tabs: WorkspaceTab[];
  onSaved: () => void;
}

function SaveDialog({ open, onClose, defaultName, tabs, onSaved }: SaveDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const { enabled: geminiEnabled, apiAvailable } = useGeminiHelpersPref();
  const showSuggestButton = geminiEnabled && apiAvailable;

  useEffect(() => {
    if (open) setName(defaultName);
  }, [open, defaultName]);

  const onSuggest = async () => {
    if (suggesting || tabs.length === 0) return;
    setSuggesting(true);
    try {
      const domains = Array.from(
        new Set(tabs.map((tb) => extractDomain(tb.url)).filter(Boolean)),
      );
      const suggested = await suggestWorkspaceName(domains);
      if (suggested) setName(suggested);
    } finally {
      setSuggesting(false);
    }
  };

  const onSave = async () => {
    if (!name.trim() || tabs.length === 0) return;
    setBusy(true);
    try {
      await saveWorkspace(name.trim(), tabs);
      toast({
        message: t('toasts.workspaceSaved', { count: tabs.length, name: name.trim() }),
        severity: 'success',
      });
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t('workspaces.saveTitle')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Stack direction="row" spacing={1} alignItems="flex-end">
            <TextField
              autoFocus
              fullWidth
              label={t('workspaces.nameLabel')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void onSave();
                }
              }}
            />
            {showSuggestButton && (
              <Tooltip title={t('workspaces.suggestNameTooltip')}>
                <span>
                  <IconButton
                    onClick={onSuggest}
                    disabled={suggesting || tabs.length === 0}
                    sx={{
                      color: 'primary.main',
                      mb: 0.5,
                    }}
                  >
                    <AutoAwesomeIcon />
                  </IconButton>
                </span>
              </Tooltip>
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {t('workspaces.captureCount', { count: tabs.length })}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          {t('settings.cancel')}
        </Button>
        <Button
          onClick={onSave}
          variant="contained"
          startIcon={<SaveIcon />}
          disabled={busy || !name.trim() || tabs.length === 0}
        >
          {t('workspaces.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function WorkspacesSection() {
  const { t, i18n } = useTranslation();
  const { tabs } = useTabs();
  const [items, setItems] = useState<Workspace[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<{ ws: Workspace; anchor: HTMLElement } | null>(null);
  const [renameFor, setRenameFor] = useState<Workspace | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const refresh = useCallback(async () => {
    setItems(await listWorkspaces());
  }, []);

  useEffect(() => {
    void refresh();
    const onChanged = () => void refresh();
    window.addEventListener(CHANGED, onChanged);
    return () => window.removeEventListener(CHANGED, onChanged);
  }, [refresh]);

  const candidate = tabsFromCurrent(tabs);
  const defaultName = (() => {
    const today = new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
    return t('workspaces.defaultName', { date: today });
  })();

  const restore = async (ws: Workspace, mode: 'newWindow' | 'currentWindow') => {
    if (ws.id === undefined) return;
    await restoreWorkspace(ws.id, mode);
    toast({
      message: t('toasts.workspaceRestored', { count: ws.tabs.length, name: ws.name }),
      severity: 'success',
    });
  };

  const updateFromCurrent = async (ws: Workspace) => {
    if (ws.id === undefined) return;
    await updateWorkspaceTabs(ws.id, candidate);
    await refresh();
    toast({ message: t('toasts.workspaceUpdated'), severity: 'success' });
  };

  const onRename = async () => {
    if (!renameFor || renameFor.id === undefined || !renameValue.trim()) return;
    await renameWorkspace(renameFor.id, renameValue.trim());
    setRenameFor(null);
    await refresh();
  };

  const onDelete = async (ws: Workspace) => {
    if (ws.id === undefined) return;
    await deleteWorkspaceById(ws.id);
    await refresh();
    toast({ message: t('toasts.workspaceDeleted', { name: ws.name }), severity: 'info' });
  };

  // Hide entirely if there are no workspaces and no current tabs to save —
  // keeps the dashboard minimal for new users until they create one.
  if (items.length === 0 && candidate.length === 0) return null;

  return (
    <Section
      title={t('sections.workspaces')}
      note={items.length || undefined}
      action={
        <Tooltip title={t('workspaces.saveCurrent')}>
          <span>
            <Button size="small" variant="text" onClick={() => setSaveOpen(true)} disabled={candidate.length === 0}>
              {t('workspaces.saveShort')}
            </Button>
          </span>
        </Tooltip>
      }
    >
      {items.length === 0 && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{t('workspaces.empty')}</Typography>
      )}
      {items.map((ws) => (
        <Box key={ws.id} className="augur-row" sx={rowSx}>
          <Box
            component="button"
            type="button"
            title={`${t('workspaces.openInNewWindow')}\n${ws.domains.join(', ')}`}
            onClick={() => void restore(ws, 'newWindow')}
            sx={rowButtonSx}
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography component="span" sx={{ display: 'block', fontSize: 13.5, fontWeight: 600, lineHeight: 1.35, ...clipSx }}>
                {ws.name}
              </Typography>
              <Typography component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.35, color: 'text.secondary', ...clipSx }}>
                {t('workspaces.tabCount', { count: ws.tabs.length })} · {relativeTime(ws.updatedAt, i18n.language)}
              </Typography>
            </Box>
            <Stack direction="row" spacing={0.5} aria-hidden>
              {ws.tabs
                .filter((x, i, all) => all.findIndex((y) => extractDomain(y.url) === extractDomain(x.url)) === i)
                .slice(0, 3)
                .map((x) => (
                  <SiteIcon key={x.url} src={faviconFor(x.url, x.favIconUrl)} />
                ))}
            </Stack>
          </Box>
          <RowAction label={t('workspaces.menu')} onClick={(e) => setMenuFor({ ws, anchor: e.currentTarget })}>
            <MoreVertIcon />
          </RowAction>
        </Box>
      ))}

      <Menu
        anchorEl={menuFor?.anchor ?? null}
        open={!!menuFor}
        onClose={() => setMenuFor(null)}
      >
        {(['newWindow', 'currentWindow'] as const).map((mode) => (
          <MenuItem
            key={mode}
            onClick={() => {
              if (menuFor) void restore(menuFor.ws, mode);
              setMenuFor(null);
            }}
          >
            {t(mode === 'newWindow' ? 'workspaces.openInNewWindow' : 'workspaces.openHere')}
          </MenuItem>
        ))}
        <MenuItem
          onClick={() => {
            if (menuFor) {
              setRenameFor(menuFor.ws);
              setRenameValue(menuFor.ws.name);
            }
            setMenuFor(null);
          }}
        >
          {t('workspaces.rename')}
        </MenuItem>
        <MenuItem
          disabled={candidate.length === 0}
          onClick={async () => {
            if (menuFor) await updateFromCurrent(menuFor.ws);
            setMenuFor(null);
          }}
        >
          {t('workspaces.updateFromCurrent')}
        </MenuItem>
        <MenuItem
          onClick={async () => {
            if (menuFor) await onDelete(menuFor.ws);
            setMenuFor(null);
          }}
          sx={{ color: 'error.main' }}
        >
          {t('workspaces.delete')}
        </MenuItem>
      </Menu>

      <SaveDialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        defaultName={defaultName}
        tabs={candidate}
        onSaved={refresh}
      />

      <Dialog
        open={!!renameFor}
        onClose={() => setRenameFor(null)}
        maxWidth="xs"
        fullWidth
       
      >
        <DialogTitle>{t('workspaces.renameTitle')}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            sx={{ mt: 1 }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void onRename();
              }
            }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRenameFor(null)}>{t('settings.cancel')}</Button>
          <Button onClick={onRename} variant="contained">
            {t('workspaces.save')}
          </Button>
        </DialogActions>
      </Dialog>
    </Section>
  );
}
