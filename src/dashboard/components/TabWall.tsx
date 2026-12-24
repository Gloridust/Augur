import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Button,
  Checkbox,
  IconButton,
  InputBase,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import InventoryIcon from '@mui/icons-material/Inventory2Outlined';
import SearchIcon from '@mui/icons-material/Search';
import CleaningServicesIcon from '@mui/icons-material/CleaningServicesOutlined';
import { activateTab, closeTabs, useTabs } from '../hooks/useTabs';
import { DeclutterDialog } from './DeclutterDialog';
import {
  fetchAllCleanupCandidates,
  logUiEvent,
  reportCleanupFeedback,
  stashItems,
} from '../api/recommendations';
import { extractDomain } from '../../shared/db';
import type { CleanupCandidate } from '../../shared/types';
import { usePins } from '../hooks/usePins';
import { notifyStashChanged } from './StashSection';
import { isCleanupSuppressed, onCleanupSuppressed } from '../cleanupSuppression';
import { toast } from './Toaster';
import { clipSx, formatDuration, RowAction, SiteIcon } from './ui';

type GroupMode = 'domain' | 'window';

interface TabGroup {
  key: string;
  label: string;
  subLabel?: string;
  tabs: chrome.tabs.Tab[];
  // The site's icon in the heading; without it each row shows its own.
  icon?: string;
  // Sites with one tab each, listed together. No "close all" here: the
  // group is a layout convenience, not something the user thinks of as one.
  mixed?: boolean;
}

const DAY_MS = 86_400_000;
const HEADING_ID = 'augur-open-tabs';

export function TabWall() {
  const { t } = useTranslation();
  const { groups, windowGroups, tabs } = useTabs();
  const { isPinned, add: pinAdd, remove: pinRemove } = usePins();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // Tabs the cleanup model thinks are done with. Marked, never ticked: in the
  // real log 260 pre-ticked batches led to one commit, and 105 of 173
  // suggested sites were used again within a day.
  const [aiSelected, setAiSelected] = useState<Map<number, CleanupCandidate>>(new Map());
  const [smartLoading, setSmartLoading] = useState(false);
  // Cooldown after the user explicitly clears the AI batch — prevents the
  // visibility-change auto-rerun from immediately re-selecting the tabs
  // they just rejected.
  const lastDismissTsRef = useRef<number>(0);
  // Track whether we've done the on-mount auto-run yet so it fires exactly
  // once after `tabs` first populates (not on every re-render).
  const hasAutoRunRef = useRef(false);
  const [filter, setFilter] = useState('');
  const [mode, setMode] = useState<GroupMode>(() => {
    const saved = (typeof localStorage !== 'undefined'
      ? (localStorage.getItem('augur:tabWallMode') as GroupMode | null)
      : null);
    return saved === 'window' ? 'window' : 'domain';
  });
  const [focusedTabId, setFocusedTabId] = useState<number | null>(null);
  const [declutterOpen, setDeclutterOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('augur:tabWallMode', mode);
    } catch {
      // ignore
    }
  }, [mode]);

  const tabGroups: TabGroup[] = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const matchTab = (tab: chrome.tabs.Tab, extra?: string): boolean => {
      if (!q) return true;
      return (
        (tab.title ?? '').toLowerCase().includes(q) ||
        (tab.url ?? '').toLowerCase().includes(q) ||
        (extra ?? '').toLowerCase().includes(q)
      );
    };

    if (mode === 'domain') {
      const sites = groups
        .map((g) => ({ ...g, tabs: g.tabs.filter((tb) => matchTab(tb, g.domain)) }))
        .filter((g) => g.tabs.length > 0);
      const singles = sites.filter((g) => g.tabs.length === 1);
      const merged = singles.length > 1 ? new Set(singles.map((g) => g.domain)) : new Set<string>();
      const out: TabGroup[] = sites
        .filter((g) => !merged.has(g.domain))
        .map((g) => ({ key: `domain:${g.domain}`, label: g.domain, tabs: g.tabs, icon: g.tabs[0].favIconUrl ?? '' }));
      if (merged.size > 0) {
        out.push({
          key: 'singles',
          label: t('tabs.singles'),
          tabs: singles.flatMap((g) => g.tabs),
          mixed: true,
        });
      }
      return out;
    }
    return windowGroups
      .map((wg): TabGroup => ({
        key: `window:${wg.windowId}`,
        label: t('tabs.windowLabel', { index: wg.windowIndex + 1 }),
        subLabel: wg.activeTabTitle,
        tabs: wg.tabs.filter((tb) => matchTab(tb)),
      }))
      .filter((g) => g.tabs.length > 0);
  }, [groups, windowGroups, filter, mode, t]);

  // Flat ordered list of tabIds for keyboard navigation across cards.
  const flatTabIds = useMemo(() => {
    const ids: number[] = [];
    for (const g of tabGroups) {
      for (const tb of g.tabs) {
        if (tb.id !== undefined) ids.push(tb.id);
      }
    }
    return ids;
  }, [tabGroups]);

  useEffect(() => {
    if (focusedTabId === null) return;
    if (!flatTabIds.includes(focusedTabId)) {
      setFocusedTabId(flatTabIds[0] ?? null);
    }
  }, [flatTabIds, focusedTabId]);

  const toggle = useCallback((id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const togglePin = useCallback(
    (tab: chrome.tabs.Tab) => {
      if (!tab.url) return;
      if (isPinned(tab.url)) void pinRemove(tab.url);
      else void pinAdd({ url: tab.url, title: tab.title ?? tab.url, favIconUrl: tab.favIconUrl });
    },
    [isPinned, pinAdd, pinRemove],
  );

  const selectGroup = (groupTabs: chrome.tabs.Tab[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const ids = groupTabs.map((t) => t.id).filter((x): x is number => x !== undefined);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) (allSelected ? next.delete(id) : next.add(id));
      return next;
    });
  };

  // Suggested tabs the user ticked and closed are agreement. An unticked one
  // says nothing — they start unticked — so it isn't logged as a rejection
  // ("Keep" in the cleanup card is that signal).
  const flushSmartCleanupFeedback = async (
    finalSelected: Set<number>,
  ): Promise<void> => {
    if (aiSelected.size === 0) return;
    const tasks: Promise<void>[] = [];
    for (const [tabId, candidate] of aiSelected) {
      if (!finalSelected.has(tabId)) continue;
      const domain = extractDomain(candidate.tab.url);
      if (!domain) continue;
      tasks.push(
        reportCleanupFeedback(domain, candidate.reason, candidate.features, 'accepted').catch(
          () => undefined,
        ),
      );
    }
    await Promise.all(tasks);
  };

  const closeSelected = async () => {
    const ids = Array.from(selected);
    // Capture commit-time AI batch composition before flush clears it.
    if (aiSelected.size > 0) {
      const aiIds = Array.from(aiSelected.keys());
      const acceptedIds = aiIds.filter((id) => selected.has(id));
      const rejectedIds = aiIds.filter((id) => !selected.has(id));
      logUiEvent({
        type: 'smart_cleanup_committed',
        count: ids.length,
        meta: {
          aiSuggested: aiIds.length,
          aiAccepted: acceptedIds.length,
          aiRejected: rejectedIds.length,
          manualAdditions: ids.length - acceptedIds.length,
        },
      });
    }
    await flushSmartCleanupFeedback(selected);
    await closeTabs(ids);
    setSelected(new Set());
    setAiSelected(new Map());
    if (ids.length > 0) {
      toast({ message: t('toasts.tabsClosed', { count: ids.length }), severity: 'success' });
    }
  };

  // Clearing the selection drops the marks too, and the cooldown keeps the
  // next visibility change from bringing them straight back.
  const clearSelection = () => {
    setSelected(new Set());
    setAiSelected(new Map());
    lastDismissTsRef.current = Date.now();
  };

  // Runs quietly, on mount and whenever the page is looked at again.
  const runSmartCleanup = useCallback(
    async () => {
      if (smartLoading) return;
      setSmartLoading(true);
      try {
        const candidates = await fetchAllCleanupCandidates();
        const openIds = new Set(
          tabs.map((tb) => tb.id).filter((x): x is number => x !== undefined),
        );
        // Uncertainty rejection: backend filters at >= 0.55 (the candidate
        // threshold), but auto-select demands stricter confidence — only
        // tabs at >= 0.60 calibrated probability go into the auto-checked
        // batch. The 0.55–0.60 band stays visible elsewhere (InlineCleanupCard)
        // but doesn't get prefilled here, where the cost of a false
        // positive is higher (user might miss-close an important tab).
        const AUTO_SELECT_THRESHOLD = 0.6;
        const map = new Map<number, CleanupCandidate>();
        for (const c of candidates) {
          if (c.score < AUTO_SELECT_THRESHOLD) continue;
          // Never auto-select a tab the user explicitly kept this session.
          if (isCleanupSuppressed(c.tab.id, c.tab.url)) continue;
          if (c.tab.id !== undefined && openIds.has(c.tab.id)) {
            map.set(c.tab.id, c);
          }
        }
        if (map.size === 0) {
          return;
        }
        logUiEvent({
          type: 'smart_cleanup_shown',
          count: map.size,
          domains: Array.from(map.values()).map((c) =>
            extractDomain(c.tab.url),
          ).filter(Boolean),
          meta: {
            preselected: false,
            announce: false,
            scores: Array.from(map.values()).map((c) => c.score),
          },
        });
        setAiSelected(map);
      } finally {
        setSmartLoading(false);
      }
    },
    [smartLoading, tabs, t],
  );

  // Auto-run #1: on mount, once `tabs` has populated. Each new dashboard
  // tab gets a fresh model evaluation without the user pressing anything.
  useEffect(() => {
    if (hasAutoRunRef.current) return;
    if (tabs.length === 0) return;
    hasAutoRunRef.current = true;
    // Preloaded in a background tab: the visibility handler below runs it
    // when the user actually arrives.
    if (document.visibilityState !== 'visible') return;
    void runSmartCleanup();
  }, [tabs.length, runSmartCleanup]);

  // Ghost-tab purge: when a tab disappears from `tabs` (closed via Cmd+W,
  // closed in another window, etc.) but is still in `aiSelected` or
  // `selected`, drop it from both sets WITHOUT logging feedback. Otherwise
  // a subsequent batch-commit would attribute the close to the AI's
  // suggestion (logging an 'accepted' for a tab the user closed for
  // unrelated reasons) and corrupt the training signal.
  useEffect(() => {
    const liveIds = new Set(
      tabs.map((tb) => tb.id).filter((x): x is number => x !== undefined),
    );
    setAiSelected((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Map(prev);
      for (const id of prev.keys()) {
        if (!liveIds.has(id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set(prev);
      for (const id of prev) {
        if (!liveIds.has(id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tabs]);

  // When the user keeps a tab in the InlineCleanupCard, that tab must
  // immediately drop out of this batch too — otherwise "关闭所选" would
  // still close it (the exact bug this coordination fixes). No feedback is
  // logged here: InlineCleanupCard already recorded the 'dismissed' signal.
  useEffect(() => {
    return onCleanupSuppressed(({ tabId }) => {
      if (tabId === undefined) return;
      setAiSelected((prev) => {
        if (!prev.has(tabId)) return prev;
        const next = new Map(prev);
        next.delete(tabId);
        return next;
      });
      setSelected((prev) => {
        if (!prev.has(tabId)) return prev;
        const next = new Set(prev);
        next.delete(tabId);
        return next;
      });
    });
  }, []);

  // Auto-run #2: every time the dashboard becomes visible (user switches
  // back to this tab). Skipped when:
  //   - the user is mid-batch (selected or AI batch still active), or
  //   - the user dismissed a batch in the last 30s (cooldown).
  useEffect(() => {
    const COOLDOWN_MS = 30_000;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (selected.size > 0 || aiSelected.size > 0) return;
      if (Date.now() - lastDismissTsRef.current < COOLDOWN_MS) return;
      void runSmartCleanup();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [selected.size, aiSelected.size, runSmartCleanup]);

  const closeGroup = async (groupTabs: chrome.tabs.Tab[]) => {
    const ids = groupTabs.map((t) => t.id).filter((x): x is number => x !== undefined);
    await closeTabs(ids);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
    if (ids.length > 0) {
      toast({ message: t('toasts.tabsClosed', { count: ids.length }), severity: 'success' });
    }
  };

  const stashTabsByIds = async (ids: number[]) => {
    const items = ids
      .map((id) => tabs.find((tb) => tb.id === id))
      .filter((tb): tb is chrome.tabs.Tab => !!tb && !!tb.url)
      .map((tb) => ({
        url: tb.url ?? '',
        title: tb.title ?? tb.url ?? '',
        favIconUrl: tb.favIconUrl,
        source: 'manual' as const,
      }));
    if (items.length === 0) return;
    await stashItems(items);
    notifyStashChanged();
    await closeTabs(ids);
    toast({ message: t('toasts.tabsStashed', { count: items.length }), severity: 'success' });
  };

  const stashSelected = async () => {
    await stashTabsByIds(Array.from(selected));
    setSelected(new Set());
  };

  const stashGroup = async (groupTabs: chrome.tabs.Tab[]) => {
    const ids = groupTabs.map((t) => t.id).filter((x): x is number => x !== undefined);
    await stashTabsByIds(ids);
  };

  const moveFocus = (delta: number) => {
    if (flatTabIds.length === 0) return;
    const cur = focusedTabId !== null ? flatTabIds.indexOf(focusedTabId) : -1;
    const nextIdx = cur < 0 ? 0 : Math.max(0, Math.min(flatTabIds.length - 1, cur + delta));
    setFocusedTabId(flatTabIds[nextIdx]);
  };

  const onListKeyDown = (e: React.KeyboardEvent) => {
    // On a row's own button or checkbox, Space and Enter press that.
    const onControl = e.target !== e.currentTarget && (e.target as HTMLElement).closest('button, input');
    if (onControl && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveFocus(1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      moveFocus(-1);
    } else if (e.key === ' ') {
      e.preventDefault();
      if (focusedTabId !== null) toggle(focusedTabId);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (focusedTabId !== null) {
        const tab = tabs.find((tb) => tb.id === focusedTabId);
        if (tab) void activateTab(tab);
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (focusedTabId !== null) {
        e.preventDefault();
        void closeTabs([focusedTabId]);
      }
    } else if (e.key === 'a' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      setSelected(new Set(flatTabIds));
    }
  };

  const suggested = [...aiSelected.keys()].filter((id) => !selected.has(id));

  return (
    <Box component="section" aria-labelledby={HEADING_ID} sx={{ minWidth: 0 }}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap sx={{ columnGap: 1.25, rowGap: 1, mb: 1.5 }}>
        <Typography id={HEADING_ID} variant="h3" component="h2">
          {t('sections.openTabs')}
        </Typography>
        <Typography className="augur-num" sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('tabs.count', { count: tabs.length })} ·{' '}
          {mode === 'domain'
            ? t('tabs.domainCount', { count: groups.length })
            : t('tabs.windowCount', { count: windowGroups.length })}
        </Typography>
        <Box sx={{ flex: 1 }} />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            width: { xs: '100%', sm: 200 },
            order: { xs: 1, sm: 0 },
            height: 32,
            px: 1.25,
            borderRadius: 999,
            backgroundColor: 'action.hover',
            transition: 'background-color 150ms ease, box-shadow 150ms ease',
            '&:focus-within': {
              backgroundColor: 'background.paper',
              boxShadow: '0 0 0 2px var(--mui-palette-primary-main)',
            },
          }}
        >
          <SearchIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
          <InputBase
            fullWidth
            value={filter}
            placeholder={t('search.placeholder')}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFilter('');
            }}
            inputProps={{ 'aria-label': t('search.placeholder') }}
            sx={{ fontSize: 13 }}
          />
          {filter && (
            <IconButton size="small" aria-label={t('launcher.clear')} onClick={() => setFilter('')} sx={{ p: 0.25 }}>
              <CloseIcon sx={{ fontSize: 15 }} />
            </IconButton>
          )}
        </Box>
        <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v as GroupMode)}>
          <ToggleButton value="domain">{t('tabs.byDomain')}</ToggleButton>
          <ToggleButton value="window">{t('tabs.byWindow')}</ToggleButton>
        </ToggleButtonGroup>
        <Tooltip title={t('declutter.tooltip')}>
          <span>
            <Button
              size="small"
              variant="outlined"
              onClick={() => setDeclutterOpen(true)}
              disabled={tabs.length === 0}
              startIcon={<CleaningServicesIcon sx={{ fontSize: 16 }} />}
            >
              {t('declutter.button')}
            </Button>
          </span>
        </Tooltip>
      </Stack>

      {/* Follows the scroll: with 50 tabs the last tick is far from the top. */}
      {selected.size > 0 && (
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{
            position: 'sticky',
            top: { xs: 68, md: 76 },
            zIndex: 2,
            mb: 1.5,
            pl: 2,
            pr: 0.75,
            py: 0.75,
            borderRadius: 999,
            backgroundColor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: '0 6px 18px -10px rgba(16, 24, 34, 0.45)',
          }}
        >
          <Typography className="augur-num" noWrap sx={{ fontSize: 13.5, fontWeight: 600 }}>
            {t('tabs.selected', { count: selected.size })}
          </Typography>
          <Button size="small" variant="text" onClick={clearSelection}>
            {t('tabs.clearSelection')}
          </Button>
          <Box sx={{ flex: 1 }} />
          <Button size="small" variant="outlined" onClick={stashSelected}>
            {t('tabs.stashSelected')}
          </Button>
          <Button size="small" variant="contained" onClick={closeSelected}>
            {t('tabs.closeSelected')}
          </Button>
        </Stack>
      )}

      {tabGroups.length === 0 ? (
        <Typography color="text.secondary" variant="body2" sx={{ py: 4 }}>
          {filter ? t('search.noResults') : t('tabs.empty')}
        </Typography>
      ) : (
        <Box
          className="augur-tabs"
          data-selecting={selected.size > 0 || undefined}
          onKeyDown={onListKeyDown}
          tabIndex={0}
          role="listbox"
          aria-multiselectable
          aria-label={t('sections.openTabs')}
          sx={{ columnWidth: 320, columnGap: 4, outline: 'none' }}
        >
          {tabGroups.map((group) => {
            const ids = group.tabs.map((tb) => tb.id).filter((x): x is number => x !== undefined);
            const picked = ids.filter((id) => selected.has(id)).length;
            return (
              <Box
                key={group.key}
                role="group"
                aria-label={group.label}
                sx={{ mb: 2.5, breakInside: group.tabs.length > 6 ? 'auto' : 'avoid' }}
              >
                <Box
                  className="augur-row"
                  sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 32, pl: 1, breakAfter: 'avoid' }}
                >
                  <Lead icon={group.icon === undefined ? undefined : <SiteIcon src={group.icon} />}>
                    <Tooltip title={t('tabs.selectAll')}>
                      <Checkbox
                        size="small"
                        sx={{ p: 0 }}
                        checked={picked === ids.length}
                        indeterminate={picked > 0 && picked < ids.length}
                        onChange={() => selectGroup(group.tabs)}
                        inputProps={{ 'aria-label': `${t('tabs.selectAll')} · ${group.label}` }}
                      />
                    </Tooltip>
                  </Lead>
                  <Typography component="h3" sx={{ fontSize: 13.5, fontWeight: 650, ...clipSx }}>
                    {group.label}
                  </Typography>
                  <Typography className="augur-num" sx={{ fontSize: 12.5, color: 'text.secondary', flexShrink: 0 }}>
                    {group.tabs.length}
                  </Typography>
                  <Typography sx={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'text.secondary', ...clipSx }}>
                    {group.subLabel}
                  </Typography>
                  {!group.mixed && (
                    <Box className="augur-actions" sx={{ display: 'flex', flexShrink: 0 }}>
                      <RowAction label={t('tabs.stashAllInDomain')} onClick={() => stashGroup(group.tabs)}>
                        <InventoryIcon />
                      </RowAction>
                      <RowAction label={t('tabs.closeAllInDomain')} onClick={() => closeGroup(group.tabs)}>
                        <CloseIcon />
                      </RowAction>
                    </Box>
                  )}
                </Box>
                {group.tabs.map((tab) => (
                  <TabRow
                    key={tab.id}
                    tab={tab}
                    focused={focusedTabId === tab.id}
                    checked={tab.id !== undefined && selected.has(tab.id)}
                    aiSuggested={tab.id !== undefined && aiSelected.has(tab.id)}
                    pinned={!!tab.url && isPinned(tab.url)}
                    showFavicon={group.icon === undefined}
                    onHover={setFocusedTabId}
                    onToggle={toggle}
                    onTogglePin={togglePin}
                  />
                ))}
              </Box>
            );
          })}
        </Box>
      )}

      <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1, columnGap: 1, color: 'text.secondary' }}>
        {suggested.length > 0 && (
          <Button
            size="small"
            variant="text"
            startIcon={<CleaningServicesIcon sx={{ fontSize: 16 }} />}
            onClick={() => setSelected((prev) => new Set([...prev, ...suggested]))}
            sx={{ ml: -1 }}
          >
            {t('tabs.pickSuggested', { count: suggested.length })}
          </Button>
        )}
        <Typography variant="caption">{t('tabs.keyboardHint')}</Typography>
      </Stack>

      <DeclutterDialog open={declutterOpen} onClose={() => setDeclutterOpen(false)} />
    </Box>
  );
}

// The 16px slot at the start of a row: the icon, or the checkbox once the
// row is hovered or anything is selected.
function Lead({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Box className="augur-lead" sx={{ position: 'relative', width: 18, height: 18, flexShrink: 0, display: 'grid', placeItems: 'center' }}>
      {icon && <Box className="augur-lead-icon">{icon}</Box>}
      <Box className="augur-check" sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        {children}
      </Box>
    </Box>
  );
}

interface TabRowProps {
  tab: chrome.tabs.Tab;
  focused: boolean;
  checked: boolean;
  aiSuggested: boolean;
  pinned: boolean;
  showFavicon: boolean;
  onHover: (id: number) => void;
  onToggle: (id: number) => void;
  onTogglePin: (tab: chrome.tabs.Tab) => void;
}

// Memoized: hovering moves the keyboard cursor, which used to re-render
// every row (a heavy user has 50+); now only the two whose `focused` flips.
const TabRow = memo(function TabRow({
  tab,
  focused,
  checked,
  aiSuggested,
  pinned,
  showFavicon,
  onHover,
  onToggle,
  onTogglePin,
}: TabRowProps) {
  const { t } = useTranslation();
  const idle = tab.active || !tab.lastAccessed ? 0 : Date.now() - tab.lastAccessed;
  return (
    <Box
      className={focused ? 'augur-row is-focused' : 'augur-row'}
      role="option"
      aria-selected={checked}
      onMouseEnter={() => tab.id !== undefined && onHover(tab.id)}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        height: 30,
        px: 1,
        borderRadius: '6px',
        backgroundColor: checked ? 'action.selected' : 'transparent',
        '&:hover': { backgroundColor: checked ? 'action.selected' : 'action.hover' },
      }}
    >
      <Lead icon={showFavicon ? <SiteIcon src={tab.favIconUrl} /> : undefined}>
        <Checkbox
          size="small"
          checked={checked}
          onChange={() => tab.id !== undefined && onToggle(tab.id)}
          inputProps={{ 'aria-label': tab.title || tab.url }}
          sx={{ p: 0 }}
        />
      </Lead>
      <Typography
        title={`${tab.title ?? ''}\n${tab.url ?? ''}`.trim()}
        onClick={() => activateTab(tab)}
        sx={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: '30px', cursor: 'pointer', ...clipSx }}
      >
        {tab.title || tab.url}
      </Typography>
      {/* Resting: how long it has been ignored. Hovered: what to do with it. */}
      <Box className="augur-rest" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, color: 'text.secondary' }}>
        {aiSuggested && (
          <Tooltip title={t('tabs.suggestedMark')}>
            <CleaningServicesIcon aria-label={t('tabs.suggestedMark')} sx={{ fontSize: 14 }} />
          </Tooltip>
        )}
        {pinned && <PushPinIcon sx={{ fontSize: 13 }} />}
        {idle >= DAY_MS && (
          <Typography component="span" className="augur-num" sx={{ fontSize: 12 }}>
            {formatDuration(idle, t)}
          </Typography>
        )}
      </Box>
      <Box className="augur-actions" sx={{ display: 'flex', flexShrink: 0 }}>
        <RowAction label={pinned ? t('pins.unpin') : t('pins.pin')} active={pinned} onClick={() => onTogglePin(tab)}>
          {pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
        </RowAction>
        <RowAction label={t('tabs.closeOne')} onClick={() => tab.id !== undefined && void closeTabs([tab.id])}>
          <CloseIcon />
        </RowAction>
      </Box>
    </Box>
  );
});
