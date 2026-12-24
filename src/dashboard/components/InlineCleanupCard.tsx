import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import BookmarkIcon from '@mui/icons-material/BookmarkAddedOutlined';
import InventoryIcon from '@mui/icons-material/Inventory2Outlined';
import { extractDomain } from '../../shared/db';
import type { CleanupCandidate } from '../../shared/types';
import { callRpc } from '../../shared/rpc';
import {
  fetchCleanupRecommendations,
  reportCleanupFeedback,
  stashItems,
} from '../api/recommendations';
import { notifyStashChanged } from './StashSection';
import { isCleanupSuppressed, suppressCleanup } from '../cleanupSuppression';
import { toast } from './Toaster';
import { onTabActivity } from '../liveRefresh';
import { clipSx, faviconFor, formatDuration, RowAction, rowSx, Section, SiteIcon } from './ui';

// The few tabs the model is surest about, with keep / stash / close on each.
export function InlineCleanupCard() {
  const { t } = useTranslation();
  const [items, setItems] = useState<CleanupCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const data = await fetchCleanupRecommendations();
    // Drop any tab the user already chose to keep this session — the model
    // hasn't changed its mind yet, but the user's explicit "keep" wins.
    setItems(data.filter((c) => !isCleanupSuppressed(c.tab.id, c.tab.url)));
  }, []);

  useEffect(() => {
    void refresh();
    return onTabActivity(() => void refresh(), {
      events: ['activated', 'removed', 'updated'],
      delayMs: 800,
    });
  }, [refresh]);

  if (!items || items.length === 0) return null;

  const removeLocal = (tabId: number | undefined) => {
    setItems((prev) => (prev ? prev.filter((p) => p.tab.id !== tabId) : prev));
  };

  const onAccept = async (c: CleanupCandidate) => {
    const domain = extractDomain(c.tab.url);
    await reportCleanupFeedback(domain, c.reason, c.features, 'accepted');
    if (c.tab.id !== undefined) await callRpc({ kind: 'closeTabs', tabIds: [c.tab.id] });
    removeLocal(c.tab.id);
    toast({ message: t('toasts.tabsClosed', { count: 1 }), severity: 'success' });
  };

  const onDismiss = async (c: CleanupCandidate) => {
    const domain = extractDomain(c.tab.url);
    // "Keep" = explicit, immediate intent. Suppress this tab from BOTH
    // cleanup surfaces for the session (broadcasts so TabWall drops it
    // from its coral-glow batch too) so it can't be closed by a later
    // "关闭所选", and won't reappear in this card on the next refresh.
    suppressCleanup(c.tab.id, c.tab.url);
    removeLocal(c.tab.id);
    await reportCleanupFeedback(domain, c.reason, c.features, 'dismissed');
  };

  const onStash = async (c: CleanupCandidate) => {
    const domain = extractDomain(c.tab.url);
    await reportCleanupFeedback(domain, c.reason, c.features, 'accepted');
    if (c.tab.url) {
      await stashItems([
        {
          url: c.tab.url,
          title: c.tab.title ?? c.tab.url,
          favIconUrl: c.tab.favIconUrl,
          source: 'cleanup',
        },
      ]);
      notifyStashChanged();
    }
    if (c.tab.id !== undefined) await callRpc({ kind: 'closeTabs', tabIds: [c.tab.id] });
    removeLocal(c.tab.id);
    toast({ message: t('toasts.tabsStashed', { count: 1 }), severity: 'success' });
  };

  const acceptAll = async () => {
    if (!items || busy) return;
    setBusy(true);
    try {
      const ids = items.map((c) => c.tab.id).filter((x): x is number => x !== undefined);
      for (const c of items) {
        const domain = extractDomain(c.tab.url);
        await reportCleanupFeedback(domain, c.reason, c.features, 'accepted');
      }
      if (ids.length > 0) {
        await callRpc({ kind: 'closeTabs', tabIds: ids });
        toast({ message: t('toasts.tabsClosed', { count: ids.length }), severity: 'success' });
      }
      setItems([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title={t('sections.cleanup')}
      note={items.length}
      action={
        <Button size="small" variant="text" onClick={acceptAll} disabled={busy}>
          {t('cleanup.acceptAll')}
        </Button>
      }
    >
      {items.map((c) => (
        <Box key={c.tab.id} className="augur-row" sx={{ ...rowSx, minHeight: 46 }}>
          <SiteIcon src={faviconFor(c.tab.url, c.tab.favIconUrl)} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography title={c.tab.title ?? c.tab.url} sx={{ fontSize: 13.5, lineHeight: 1.35, ...clipSx }}>
              {c.tab.title || c.tab.url}
            </Typography>
            <Typography sx={{ fontSize: 12, lineHeight: 1.35, color: 'text.secondary', ...clipSx }}>
              {formatDuration(c.features.timeSinceFocusMs, t)} · {t(`reasons.${c.reason}`, { defaultValue: c.reason })}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', flexShrink: 0 }}>
            <RowAction label={t('cleanup.dismiss')} onClick={() => void onDismiss(c)}>
              <BookmarkIcon />
            </RowAction>
            <RowAction label={t('cleanup.stash')} onClick={() => void onStash(c)}>
              <InventoryIcon />
            </RowAction>
            <RowAction label={t('cleanup.close')} onClick={() => void onAccept(c)}>
              <CloseIcon />
            </RowAction>
          </Box>
        </Box>
      ))}
    </Section>
  );
}
