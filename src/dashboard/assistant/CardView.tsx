import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, ButtonBase, Checkbox, InputBase, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import PublicIcon from '@mui/icons-material/Public';
import { restoreWorkspace, saveWorkspace } from '../api/recommendations';
import { notifyWorkspacesChanged, tabsFromCurrent } from '../components/WorkspacesSection';
import { toast } from '../components/Toaster';
import { searchUrlFor, useSearchEngine } from '../hooks/useSearchEngine';
import { cleanRows, createGroups, openPage, reopen, ungroup } from './actions';
import type { Card, TabRow } from './cards';
import { ago, openTabs, QUIZ_SIZE } from './tools';
import type { Assistant, ChatMessage } from './useAssistant';

type Of<K extends Card['kind']> = Extract<Card, { kind: K }>;
interface Props<K extends Card['kind']> {
  card: Of<K>;
  update: (card: Card) => void;
}

export function CardView({ message, chat }: { message: ChatMessage; chat: Assistant }) {
  const card = message.card!;
  const update = (next: Card) => void chat.setCard(message.id, next);
  switch (card.kind) {
    case 'pages':
      return <Pages card={card} />;
    case 'search':
      return <Search card={card} busy={chat.busy} update={update} onWiki={() => void chat.readWikipedia(message.id, card)} />;
    case 'clean':
      return <Clean card={card} update={update} />;
    case 'groups':
      return <Groups card={card} update={update} />;
    case 'saveWorkspace':
      return <SaveWorkspace card={card} update={update} />;
    case 'workspaces':
      return <Workspaces card={card} />;
    case 'recap':
      return <Recap card={card} />;
    case 'quiz':
      return <Quiz card={card} update={update} busy={chat.busy} onMore={(text) => void chat.send(text, { tool: 'quiz', query: card.topic })} />;
    case 'choices':
      return (
        <Choices
          card={card}
          busy={chat.busy}
          onPick={(option, text) => {
            update({ ...card, picked: option });
            void chat.send(text, { tool: 'chat', query: '' });
          }}
        />
      );
    case 'sources':
      return <Pages card={{ kind: 'pages', source: 'history', items: card.items.map((x) => ({ ...x, domain: 'wikipedia.org' })) }} />;
  }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        border: '1px solid var(--mui-palette-divider)',
        borderRadius: 1.5,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      {children}
    </Box>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      flexWrap="wrap"
      useFlexGap
      spacing={1}
      sx={{ px: 1.25, py: 1, borderTop: '1px solid var(--mui-palette-divider)' }}
    >
      {children}
    </Stack>
  );
}

// Only the icon the tab already has. Asking a favicon service for a page
// out of the user's history would tell it which sites they visit.
function Icon({ src }: { src?: string }) {
  return src ? (
    <Box component="img" alt="" src={src} sx={{ width: 16, height: 16, flexShrink: 0, borderRadius: 0.5 }} />
  ) : (
    <PublicIcon sx={{ fontSize: 16, flexShrink: 0, color: 'text.disabled' }} />
  );
}

function Line({ icon, title, note }: { icon?: string; title: string; note?: string }) {
  return (
    <>
      <Icon src={icon} />
      <Box sx={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
        <Typography noWrap sx={{ fontSize: 13, lineHeight: 1.35 }}>
          {title}
        </Typography>
        {note && (
          <Typography noWrap sx={{ fontSize: 11.5, lineHeight: 1.3, color: 'text.secondary' }}>
            {note}
          </Typography>
        )}
      </Box>
    </>
  );
}

const rowSx = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 1.25,
  px: 1.25,
  py: 0.75,
  '&:hover': { bgcolor: 'action.hover' },
  '&.Mui-focusVisible': { bgcolor: 'action.focus' },
} as const;

function Pages({ card }: { card: Of<'pages'> }) {
  const { t } = useTranslation();
  return (
    <Shell>
      {card.items.map((p, i) => (
        <ButtonBase key={`${p.url}-${i}`} sx={rowSx} onClick={() => void openPage(p)}>
          <Line
            icon={p.icon}
            title={p.title}
            note={p.ts ? `${p.domain} · ${t('ai.tools.ago', { ago: ago(Date.now() - p.ts, t) })}` : p.domain}
          />
        </ButtonBase>
      ))}
    </Shell>
  );
}

function Search({ card, update, busy, onWiki }: Props<'search'> & { busy: boolean; onWiki: () => void }) {
  const { t } = useTranslation();
  const [engine] = useSearchEngine();
  const [query, setQuery] = useState(card.query);
  const search = () => {
    if (!query.trim()) return;
    if (query !== card.query) update({ ...card, query });
    void chrome.tabs.create({ url: searchUrlFor(engine, query.trim()) });
  };
  return (
    <Shell>
      <InputBase
        fullWidth
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) search();
        }}
        inputProps={{ 'aria-label': t('ai.card.query') }}
        sx={{ px: 1.25, py: 0.75, fontSize: 13.5, fontWeight: 500 }}
      />
      <Footer>
        <Button
          size="small"
          variant="contained"
          disabled={!query.trim()}
          onClick={search}
        >
          {t('ai.card.search', { engine: engine === 'bing' ? 'Bing' : 'Google' })}
        </Button>
        {!card.wiki && (
          <Button size="small" variant="outlined" disabled={busy} onClick={onWiki}>
            {t('ai.card.wiki')}
          </Button>
        )}
      </Footer>
    </Shell>
  );
}

function Clean({ card, update }: Props<'clean'>) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  if (card.result) {
    const { action, rows, undone } = card.result;
    return (
      <Shell>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.25, py: 0.75 }}>
          <CheckIcon sx={{ fontSize: 18, color: 'success.main' }} />
          <Typography sx={{ flex: 1, fontSize: 13 }}>
            {undone
              ? t('ai.card.reopened', { count: rows.length })
              : t(action === 'closed' ? 'ai.card.closed' : 'ai.card.stashed', { count: rows.length })}
          </Typography>
          {action === 'closed' && !undone && (
            <Button
              size="small"
              variant="text"
              onClick={() => {
                update({ ...card, result: { ...card.result!, undone: true } });
                void reopen(rows);
              }}
            >
              {t('ai.card.undo')}
            </Button>
          )}
        </Stack>
      </Shell>
    );
  }

  const all = picked.size === card.rows.length;
  const run = async (action: 'closed' | 'stashed') => {
    setBusy(true);
    try {
      const rows = await cleanRows(card.rows.filter((r) => picked.has(r.tabId)), action);
      if (rows.length < picked.size) toast({ message: t('ai.card.someMoved'), severity: 'info' });
      const rest = card.rows.filter((r) => !picked.has(r.tabId));
      setPicked(new Set());
      update(rows.length ? { ...card, rows: rest, result: { action, rows } } : { ...card, rows: rest });
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <Shell>
      <Box sx={{ maxHeight: 280, overflowY: 'auto' }}>
        {card.rows.map((r: TabRow) => (
          <Box component="label" key={r.tabId} sx={{ ...rowSx, py: 0.4, cursor: 'pointer' }}>
            <Checkbox size="small" checked={picked.has(r.tabId)} onChange={() => toggle(r.tabId)} />
            <Line icon={r.icon} title={r.title} note={r.note} />
          </Box>
        ))}
      </Box>
      <Footer>
        <Button size="small" variant="contained" disabled={!picked.size || busy} onClick={() => void run('closed')}>
          {picked.size ? t('ai.card.close', { count: picked.size }) : t('ai.card.closeNone')}
        </Button>
        <Button size="small" variant="outlined" disabled={!picked.size || busy} onClick={() => void run('stashed')}>
          {t('ai.card.stash')}
        </Button>
        <Button
          size="small"
          variant="text"
          sx={{ ml: 'auto' }}
          onClick={() => setPicked(all ? new Set() : new Set(card.rows.map((r) => r.tabId)))}
        >
          {t(all ? 'ai.card.selectNone' : 'ai.card.selectAll')}
        </Button>
      </Footer>
    </Shell>
  );
}

function Groups({ card, update }: Props<'groups'>) {
  const { t } = useTranslation();
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const chosen = card.groups.filter((g) => !off.has(g.topic));
  const done = card.result && !card.result.undone;
  const apply = async () => {
    setBusy(true);
    try {
      const result = await createGroups(chosen.map((g) => ({ ...g, title: t(`ai.topics.${g.topic}`) })));
      update({ ...card, groups: chosen, result });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <Box sx={{ maxHeight: 300, overflowY: 'auto' }}>
        {card.groups.map((g) => (
          <Box
            component="label"
            key={g.topic}
            sx={{ ...rowSx, py: 0.5, alignItems: 'flex-start', cursor: done ? 'default' : 'pointer' }}
          >
            {!done && (
              <Checkbox
                size="small"
                checked={!off.has(g.topic)}
                onChange={() =>
                  setOff((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(g.topic)) next.add(g.topic);
                    return next;
                  })
                }
              />
            )}
            <Box sx={{ minWidth: 0, flex: 1, py: 0.4 }}>
              <Typography sx={{ fontSize: 13, fontWeight: 600 }}>
                {t(`ai.topics.${g.topic}`)}{' '}
                <Box component="span" className="augur-num" sx={{ fontWeight: 400, color: 'text.secondary' }}>
                  {g.tabs.length}
                </Box>
              </Typography>
              {g.tabs.slice(0, 4).map((r) => (
                <Typography key={r.tabId} noWrap sx={{ fontSize: 12, color: 'text.secondary' }}>
                  {r.title}
                </Typography>
              ))}
              {g.tabs.length > 4 && (
                <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                  {t('ai.card.more', { count: g.tabs.length - 4 })}
                </Typography>
              )}
            </Box>
          </Box>
        ))}
      </Box>
      <Footer>
        {done ? (
          <>
            <CheckIcon sx={{ fontSize: 18, color: 'success.main' }} />
            <Typography sx={{ flex: 1, fontSize: 13 }}>{t('ai.card.grouped', { count: card.result!.tabIds.length })}</Typography>
            <Button
              size="small"
              variant="text"
              onClick={() => {
                void ungroup(card.result!.groupIds);
                update({ ...card, result: { ...card.result!, undone: true } });
              }}
            >
              {t('ai.card.undo')}
            </Button>
          </>
        ) : (
          <Button size="small" variant="contained" disabled={!chosen.length || busy} onClick={() => void apply()}>
            {t('ai.card.group', { count: chosen.length })}
          </Button>
        )}
      </Footer>
    </Shell>
  );
}

function SaveWorkspace({ card, update }: Props<'saveWorkspace'>) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState(
    () =>
      card.name ||
      t('workspaces.defaultName', {
        date: new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).format(new Date()),
      }),
  );
  const save = async () => {
    const id = await saveWorkspace(name.trim(), tabsFromCurrent(await openTabs()));
    if (id === null) return toast({ message: t('ai.failed'), severity: 'error' });
    notifyWorkspacesChanged();
    update({ ...card, name: name.trim(), saved: true });
  };
  if (card.saved) {
    return (
      <Shell>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.25, py: 1 }}>
          <CheckIcon sx={{ fontSize: 18, color: 'success.main' }} />
          <Typography sx={{ fontSize: 13 }}>{t('toasts.workspaceSaved', { count: card.count, name: card.name })}</Typography>
        </Stack>
      </Shell>
    );
  }
  return (
    <Shell>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ p: 1 }}>
        <InputBase
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && name.trim()) void save();
          }}
          inputProps={{ 'aria-label': t('workspaces.nameLabel') }}
          sx={{ flex: 1, px: 1, py: 0.25, fontSize: 13.5, borderRadius: 1, bgcolor: 'action.hover' }}
        />
        <Button size="small" variant="contained" disabled={!name.trim()} onClick={() => void save()}>
          {t('ai.card.saveTabs', { count: card.count })}
        </Button>
      </Stack>
    </Shell>
  );
}

function Workspaces({ card }: { card: Of<'workspaces'> }) {
  const { t } = useTranslation();
  return (
    <Shell>
      {card.items.map((w) => (
        <Stack key={w.id} direction="row" alignItems="center" spacing={1} sx={{ px: 1.25, py: 0.75 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 13, fontWeight: 500 }}>
              {w.name}
            </Typography>
            <Typography noWrap sx={{ fontSize: 11.5, color: 'text.secondary' }}>
              {t('ai.card.tabs', { count: w.count })} · {w.domains.join(', ')}
            </Typography>
          </Box>
          <Button size="small" variant="outlined" onClick={() => void restoreWorkspace(w.id, 'newWindow')}>
            {t('ai.card.open')}
          </Button>
        </Stack>
      ))}
    </Shell>
  );
}

function Recap({ card }: { card: Of<'recap'> }) {
  const { t } = useTranslation();
  const rows: Array<[string, string]> = [
    [t('ai.card.focus'), t('duration.minutes', { count: card.focusMinutes })],
    [t('ai.card.sites'), String(card.sites)],
    [t('ai.card.opened'), String(card.tabs)],
  ];
  if (card.top) rows.push([t('ai.card.top'), `${card.top.domain} · ${t('duration.minutes', { count: card.top.minutes })}`]);
  if (card.hour !== undefined) rows.push([t('ai.card.busiest'), `${card.hour}:00–${(card.hour + 1) % 24}:00`]);
  return (
    <Shell>
      <Box component="dl" sx={{ m: 0, px: 1.5, py: 1 }}>
        {rows.map(([label, value]) => (
          <Stack key={label} direction="row" justifyContent="space-between" spacing={2} sx={{ py: 0.4, fontSize: 13 }}>
            <Box component="dt" sx={{ color: 'text.secondary' }}>
              {label}
            </Box>
            <Box component="dd" className="augur-num" sx={{ m: 0, fontWeight: 500, textAlign: 'right' }}>
              {value}
            </Box>
          </Stack>
        ))}
      </Box>
    </Shell>
  );
}

const optionSx = {
  width: '100%',
  justifyContent: 'flex-start',
  gap: 1,
  px: 1.25,
  py: 0.9,
  fontSize: 13.5,
  fontFamily: 'inherit',
  textAlign: 'left',
  borderRadius: 1,
  border: '1px solid var(--mui-palette-divider)',
  transition: 'background-color 150ms ease, border-color 150ms ease',
  '&:hover': { bgcolor: 'action.hover' },
} as const;

function Quiz({ card, update, busy, onMore }: Props<'quiz'> & { busy: boolean; onMore: (text: string) => void }) {
  const { t } = useTranslation();
  const firstOpen = card.questions.findIndex((q) => q.picked === undefined);
  const [at, setAt] = useState(firstOpen === -1 ? card.questions.length - 1 : firstOpen);
  const q = card.questions[at];
  const answered = q.picked !== undefined;
  const writing = busy && card.questions.length < QUIZ_SIZE;
  const last = at === card.questions.length - 1 && !writing;
  const score = card.questions.filter((x) => x.picked === x.answer).length;
  const pick = (i: number) =>
    update({ ...card, questions: card.questions.map((x, j) => (j === at ? { ...x, picked: i } : x)) });
  return (
    <Shell>
      <Box sx={{ p: 1.25 }}>
        <Typography className="augur-num" sx={{ fontSize: 11.5, color: 'text.secondary' }}>
          {at + 1} / {writing ? QUIZ_SIZE : card.questions.length}
        </Typography>
        <Typography sx={{ mt: 0.25, mb: 1.25, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>{q.question}</Typography>
        <Stack spacing={0.75}>
          {q.options.map((o, i) => {
            const right = answered && i === q.answer;
            const wrong = answered && i === q.picked && !right;
            return (
              <ButtonBase
                key={o}
                disabled={answered}
                onClick={() => pick(i)}
                sx={{
                  ...optionSx,
                  ...(right && { borderColor: 'success.main', bgcolor: 'color-mix(in srgb, var(--mui-palette-success-main) 12%, transparent)' }),
                  ...(wrong && { borderColor: 'error.main', bgcolor: 'color-mix(in srgb, var(--mui-palette-error-main) 10%, transparent)' }),
                }}
              >
                <Box sx={{ width: 16, flexShrink: 0, color: 'text.secondary' }}>
                  {right ? (
                    <CheckIcon sx={{ fontSize: 16, color: 'success.main', display: 'block' }} />
                  ) : wrong ? (
                    <CloseIcon sx={{ fontSize: 16, color: 'error.main', display: 'block' }} />
                  ) : (
                    'ABCD'[i]
                  )}
                </Box>
                {o}
              </ButtonBase>
            );
          })}
        </Stack>
        {answered && (
          <Typography role="status" sx={{ mt: 1.25, fontSize: 12.5, lineHeight: 1.5, color: 'text.secondary' }}>
            {q.why}
          </Typography>
        )}
      </Box>
      {answered && (
        <Footer>
          <Typography className="augur-num" sx={{ flex: 1, fontSize: 12.5, color: 'text.secondary' }}>
            {last ? t('ai.card.score', { score, total: card.questions.length }) : t('ai.card.mayErr')}
          </Typography>
          {last ? (
            <Button size="small" variant="outlined" disabled={busy} onClick={() => onMore(t('ai.card.moreQuiz'))}>
              {t('ai.card.moreQuiz')}
            </Button>
          ) : (
            <Button
              size="small"
              variant="contained"
              disabled={at + 1 >= card.questions.length}
              onClick={() => setAt(at + 1)}
            >
              {t(at + 1 >= card.questions.length ? 'ai.card.writing' : 'ai.card.next')}
            </Button>
          )}
        </Footer>
      )}
    </Shell>
  );
}

function Choices({ card, busy, onPick }: { card: Of<'choices'>; busy: boolean; onPick: (option: string, text: string) => void }) {
  const { t } = useTranslation();
  return (
    <Stack spacing={0.75}>
      {card.options.map((o) => (
        <ButtonBase
          key={o}
          disabled={busy || !!card.picked}
          onClick={() => onPick(o, t('ai.card.picked', { option: o }))}
          sx={{
            ...optionSx,
            bgcolor: 'background.paper',
            ...(card.picked === o && { borderColor: 'primary.main', color: 'primary.main', fontWeight: 600 }),
            ...(card.picked && card.picked !== o && { opacity: 0.55 }),
          }}
        >
          {o}
        </ButtonBase>
      ))}
    </Stack>
  );
}
