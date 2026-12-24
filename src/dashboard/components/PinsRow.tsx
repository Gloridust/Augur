import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, IconButton, Tooltip } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import type { PinnedItem } from '../../shared/types';
import { usePins } from '../hooks/usePins';
import { markManualReorder } from '../hooks/useSmartPinSort';
import { openUrlViaSw } from '../api/recommendations';
import { clipSx, faviconFor, rowButtonSx, SiteIcon } from './ui';

// One pinned site, draggable to reorder.
function PinChip({
  item,
  onOpen,
  onUnpin,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragging,
  isDropTarget,
}: {
  item: PinnedItem;
  onOpen: () => void;
  onUnpin: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  isDragging: boolean;
  isDropTarget: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Box
      draggable
      className="augur-row"
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.key);
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver(e);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      onDragEnd={onDragEnd}
      sx={{
        flexShrink: 0,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        borderRadius: '10px',
        opacity: isDragging ? 0.4 : 1,
        // Where it would land.
        boxShadow: isDropTarget ? 'inset 2px 0 0 var(--mui-palette-primary-main)' : 'none',
        transition: 'background-color 120ms ease',
        '&:hover': { backgroundColor: 'action.hover' },
      }}
    >
      <Box
        component="button"
        type="button"
        onClick={onOpen}
        title={item.title || item.url}
        sx={{ ...rowButtonSx, gap: 1, height: 40, pl: 0.75, pr: 1.5, borderRadius: '10px' }}
      >
        <SiteIcon plate size={18} src={faviconFor(item.url, item.favIconUrl)} />
        <Box component="span" sx={{ fontSize: 13.5, fontWeight: 500, maxWidth: 150, ...clipSx }}>
          {item.title || item.domain}
        </Box>
      </Box>
      <IconButton
        size="small"
        className="augur-actions"
        aria-label={`${t('pins.unpin')} · ${item.title || item.domain}`}
        onClick={onUnpin}
        sx={{
          position: 'absolute',
          top: -4,
          right: -4,
          p: '3px',
          color: 'text.secondary',
          backgroundColor: 'background.paper',
          border: '1px solid var(--mui-palette-divider)',
          '&:hover': { backgroundColor: 'background.paper', color: 'text.primary' },
        }}
      >
        <CloseIcon sx={{ fontSize: 12 }} />
      </IconButton>
    </Box>
  );
}

export function PinsRow() {
  const { t } = useTranslation();
  const { pins, smartSortApplied, remove, reorder } = usePins({ ranked: true });
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  if (pins.length === 0) return null;

  const onDrop = (targetKey: string) => {
    if (!draggingKey || draggingKey === targetKey) {
      setDraggingKey(null);
      setDropTargetKey(null);
      return;
    }
    // Build new key order: remove dragged, insert before target.
    const ordered = pins.map((p) => p.key);
    const without = ordered.filter((k) => k !== draggingKey);
    const targetIdx = without.indexOf(targetKey);
    if (targetIdx < 0) {
      setDraggingKey(null);
      setDropTargetKey(null);
      return;
    }
    const next = [
      ...without.slice(0, targetIdx),
      draggingKey,
      ...without.slice(targetIdx),
    ];
    void reorder(next);
    markManualReorder();
    setDraggingKey(null);
    setDropTargetKey(null);
  };

  return (
    <Box
      component="nav"
      aria-label={t('pins.heading')}
      onDragOver={(e) => e.preventDefault()}
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5, mx: -0.75 }}
    >
      {pins.map((p) => (
        <PinChip
          key={p.key}
          item={p}
          isDragging={draggingKey === p.key}
          isDropTarget={dropTargetKey === p.key && draggingKey !== null && draggingKey !== p.key}
          onOpen={() => void openUrlViaSw(p.url)}
          onUnpin={() => void remove(p.key)}
          onDragStart={() => setDraggingKey(p.key)}
          onDragOver={() => setDropTargetKey(p.key)}
          onDrop={() => onDrop(p.key)}
          onDragEnd={() => {
            setDraggingKey(null);
            setDropTargetKey(null);
          }}
        />
      ))}
      {smartSortApplied && (
        <Tooltip title={t('pins.smartSortHint')}>
          <Box
            component="span"
            tabIndex={0}
            aria-label={t('pins.smartSortBadge')}
            sx={{ display: 'flex', p: 1, color: 'text.secondary' }}
          >
            <AutoAwesomeIcon sx={{ fontSize: 15 }} />
          </Box>
        </Tooltip>
      )}
    </Box>
  );
}
