import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import type { StashedTab } from '../../shared/types';
import {
  deleteStashedItems,
  listStashedItems,
  unstashItem,
} from '../api/recommendations';
import { clipSx, faviconFor, relativeTime, RowAction, rowButtonSx, rowSx, Section, SiteIcon } from './ui';

// What fits beside the tab list; the rest is one click away.
const SHOWN = 8;

// Broadcast helper — sections that move tabs into stash call this so the
// stash list refreshes immediately without waiting for the next mount.
export function notifyStashChanged(): void {
  window.dispatchEvent(new Event('augur:stash-changed'));
}

export function StashSection() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<StashedTab[]>([]);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      setItems(await listStashedItems());
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const handler = () => refresh();
    window.addEventListener('augur:stash-changed', handler);
    return () => window.removeEventListener('augur:stash-changed', handler);
  }, [refresh]);

  // Hide entirely when stash is empty — keeps the dashboard tidy.
  if (items.length === 0) return null;

  const onOpen = async (item: StashedTab) => {
    if (item.id === undefined) return;
    await unstashItem(item.id);
    setItems((prev) => prev.filter((p) => p.id !== item.id));
  };

  const onDelete = async (item: StashedTab) => {
    if (item.id === undefined) return;
    await deleteStashedItems([item.id]);
    setItems((prev) => prev.filter((p) => p.id !== item.id));
  };

  const onOpenAll = async () => {
    setBusy(true);
    try {
      for (const item of items) {
        if (item.id === undefined) continue;
        await unstashItem(item.id);
      }
      setItems([]);
    } finally {
      setBusy(false);
    }
  };

  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <Section
      title={t('sections.stash')}
      note={items.length}
      action={
        <Button size="small" variant="text" onClick={onOpenAll} disabled={busy}>
          {t('stash.openAll')}
        </Button>
      }
    >
      {shown.map((item) => (
        <Box key={item.id} className="augur-row" sx={rowSx}>
          <Box
            component="button"
            type="button"
            title={`${t('stash.open')}\n${item.title}\n${item.url}`}
            onClick={() => void onOpen(item)}
            sx={rowButtonSx}
          >
            <SiteIcon src={faviconFor(item.url, item.favIconUrl)} />
            <Box sx={{ minWidth: 0 }}>
              <Typography component="span" sx={{ display: 'block', fontSize: 13.5, lineHeight: 1.35, ...clipSx }}>
                {item.title}
              </Typography>
              <Typography component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.35, color: 'text.secondary', ...clipSx }}>
                {[item.domain, relativeTime(item.stashedAt, i18n.language), item.source === 'cleanup' ? t('stash.fromCleanup') : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography>
            </Box>
          </Box>
          <Box className="augur-actions" sx={{ flexShrink: 0 }}>
            <RowAction label={t('stash.delete')} onClick={() => void onDelete(item)}>
              <DeleteIcon />
            </RowAction>
          </Box>
        </Box>
      ))}
      {items.length > SHOWN && (
        <Button size="small" variant="text" onClick={() => setAll(!all)} sx={{ mt: 0.5, ml: -1 }}>
          {all ? t('stash.showLess') : t('stash.showAll', { count: items.length })}
        </Button>
      )}
    </Section>
  );
}
