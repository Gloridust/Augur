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
import { cleanRows, createGroups, forgetRows, openPage, reopen, ungroup } from './actions';
import type { Forget } from '../../shared/types';
import type { Card, TabRow } from './cards';
import { howLong } from './stats';
import type { Step } from './tool';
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
    case 'forget':
      return <ForgetList card={card} busy={!!message.streaming} onDone={(what, count) => void chat.forgotten(message.id, what, count)} />;
    case 'stats':
      return <Stats card={card} />;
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

// Unlike closing a tab, this can't be undone, so it takes a second click.
function ForgetList({ card, busy, onDone }: { card: Of<'forget'>; busy: boolean; onDone: (what: Forget, count: number) => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sure, setSure] = useState(false);
  const [working, setWorking] = useState(false);

  if (card.deleted !== undefined) {
    return (
      <Shell>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.25, py: 1 }}>
          <CheckIcon sx={{ fontSize: 18, color: 'success.main' }} />
          <Typography role="status" sx={{ fontSize: 13 }}>{t('ai.card.deleted', { count: card.deleted })}</Typography>
        </Stack>
      </Shell>
    );
  }

  const rows = card.rows.filter((r) => picked.has(r.key));
  const sites = !card.rows[0]?.urls;
  const pages = rows.reduce((n, r) => n + (sites ? r.count : 1), 0);
  const all = rows.length === card.rows.length;
  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const run = async () => {
    setWorking(true);
    try {
      onDone(await forgetRows(card, rows), pages);
    } catch (err) {
      console.warn('[augur] deleting history failed', err);
      toast({ message: t('ai.card.deleteFailed'), severity: 'error' });
      setSure(false);
    } finally {
      setWorking(false);
    }
  };
  return (
    <Shell>
      <Box sx={{ maxHeight: 280, overflowY: 'auto' }}>
        {card.rows.map((r) => (
          <Box component="label" key={r.key} sx={{ ...rowSx, py: 0.4, cursor: 'pointer' }}>
            <Checkbox size="small" checked={picked.has(r.key)} disabled={sure} onChange={() => toggle(r.key)} />
            <Line
              title={r.title}
              note={
                sites
                  ? t('ai.card.pageCount', { count: r.count })
                  : [r.domain, r.ts && t('ai.tools.ago', { ago: ago(Date.now() - r.ts, t) }), r.count > 1 && t('ai.card.addresses', { count: r.count })].filter(Boolean).join(' · ')
              }
            />
          </Box>
        ))}
      </Box>
      <Footer>
        {sure ? (
          <>
            <Typography ref={(el: HTMLElement | null) => el?.parentElement?.scrollIntoView({ block: 'nearest' })} sx={{ flex: '1 1 280px', fontSize: 12.5, lineHeight: 1.5 }}>
              {t(sites && card.start !== undefined ? 'ai.card.deleteSurePeriod' : 'ai.card.deleteSure', { count: pages })}
            </Typography>
            <Button size="small" variant="text" disabled={working} onClick={() => setSure(false)}>
              {t('ai.card.cancel')}
            </Button>
            <Button size="small" variant="contained" color="error" disabled={working} onClick={() => void run()}>
              {t('ai.card.deleteNow')}
            </Button>
          </>
        ) : (
          <>
            <Button size="small" variant="contained" disabled={!rows.length || busy} onClick={() => setSure(true)}>
              {rows.length ? t('ai.card.delete', { count: pages }) : t('ai.card.deleteNone')}
            </Button>
            <Button size="small" variant="text" sx={{ ml: 'auto' }} onClick={() => setPicked(all ? new Set() : new Set(card.rows.map((r) => r.key)))}>
              {t(all ? 'ai.card.selectNone' : 'ai.card.selectAll')}
            </Button>
          </>
        )}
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

function Stats({ card }: { card: Of<'stats'> }) {
  const { t, i18n } = useTranslation();
  const day = (ts: number) => new Date(ts).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' });
  const span = (from: number, to: number) => (day(from) === day(to - 1) ? day(from) : `${day(from)} – ${day(to - 1)}`);
  const byVisits = card.show === 'most_visited';
  const value = (r: { focusMs: number; visits: number }) => (byVisits ? r.visits : r.focusMs);
  const max = Math.max(1, ...card.rows.map(value));
  const time = (ms: number) => howLong(ms, t);
  const columns = card.show === 'hours' || card.show === 'days';
  const name = (label: string) => {
    if (card.show === 'days') return day(new Date(`${label}T00:00`).getTime());
    if (card.show !== 'compare') return label;
    const [from, to] = label.split('/').map((x) => new Date(`${x}T00:00`).getTime());
    return span(from, to + 1);
  };
  return (
    <Shell>
      <Box sx={{ px: 1.5, py: 1.25 }}>
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary', overflowWrap: 'anywhere' }}>
          {[span(card.start, card.end), card.only?.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}
        </Typography>
        <Stack direction="row" flexWrap="wrap" columnGap={2} sx={{ mb: 1.25, fontSize: 13 }}>
          {[
            [time(card.focusMs), t('ai.card.focus')],
            [card.visits.toLocaleString(), t('ai.card.pages')],
            ...(card.only ? [] : [[card.sites.toLocaleString(), t('ai.card.sites')]]),
          ].map(([n, label]) => (
            <Box key={label} component="span" sx={{ color: 'text.secondary' }}>
              <Box component="span" className="augur-num" sx={{ fontWeight: 600, color: 'text.primary' }}>
                {n}
              </Box>{' '}
              {label}
            </Box>
          ))}
        </Stack>
        {columns ? (
          <>
            <Stack direction="row" alignItems="flex-end" sx={{ height: 72, gap: '2px' }}>
              {card.rows.map((r) => (
                <Box
                  key={r.label}
                  title={`${name(r.label)} · ${time(r.focusMs)}`}
                  sx={{ flex: 1, minWidth: 0, height: `${Math.max(3, (100 * value(r)) / max)}%`, borderRadius: '2px 2px 0 0', bgcolor: value(r) ? 'primary.main' : 'action.selected' }}
                />
              ))}
            </Stack>
            <Stack direction="row" justifyContent="space-between" className="augur-num" sx={{ mt: 0.5, fontSize: 11.5, color: 'text.secondary' }}>
              {(card.show === 'hours' ? ['0:00', '12:00', '24:00'] : [...new Set([name(card.rows[0].label), name(card.rows[card.rows.length - 1].label)])]).map((x) => (
                <span key={x}>{x}</span>
              ))}
            </Stack>
          </>
        ) : (
          <Stack component="ol" spacing={0.9} sx={{ m: 0, p: 0, listStyle: 'none', fontSize: 13 }}>
            {card.rows.map((r) => (
              <Box component="li" key={r.label}>
                <Stack direction="row" justifyContent="space-between" spacing={2}>
                  <Typography noWrap sx={{ fontSize: 'inherit' }}>
                    {name(r.label)}
                  </Typography>
                  <Box component="span" className="augur-num" sx={{ flexShrink: 0, color: 'text.secondary' }}>
                    {byVisits ? t('ai.card.pageCount', { count: r.visits }) : time(r.focusMs)}
                  </Box>
                </Stack>
                <Box sx={{ mt: 0.4, height: 4, borderRadius: 1, bgcolor: 'primary.main', width: `${Math.max(1, (100 * value(r)) / max)}%` }} />
              </Box>
            ))}
          </Stack>
        )}
      </Box>
    </Shell>
  );
}

// What the model really called, with what, and what came back.
export function Steps({ steps }: { steps: Step[] }) {
  const { t } = useTranslation();
  return (
    <Stack spacing={0.25}>
      {steps.map((s, i) => {
        const given = Object.entries(s.args).filter(([, v]) => v !== '' && v !== 0 && !['any', 'yes', 'no'].includes(String(v)));
        return (
          <Box
            key={i}
            component="details"
            sx={{ fontSize: 12.5, color: 'text.secondary', '& summary': { cursor: 'pointer', overflowWrap: 'anywhere' }, '& summary:hover': { color: 'text.primary' } }}
          >
            <summary>
              {t(`ai.tool.${s.tool}`)}
              {given.length > 0 && ` · ${given.map(([, v]) => v).join(' · ')}`}
            </summary>
            <Box
              component="pre"
              sx={{ m: 0, mt: 0.5, p: 1, borderRadius: 1, bgcolor: 'action.hover', fontSize: 11.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 220, overflowY: 'auto' }}
            >
              {`${s.tool}(${JSON.stringify(s.args)})`}
              {s.result && `\n\n${s.result}`}
            </Box>
          </Box>
        );
      })}
    </Stack>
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
