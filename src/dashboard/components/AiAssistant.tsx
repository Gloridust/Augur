// "Augur AI" — the wand in the nav. Opens as a small panel under the
// button; the enlarge button turns the same conversation into a large
// window for longer chats. All state is in assistant/useAssistant.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Chip, Dialog, IconButton, InputBase, Popover, Stack, Tooltip, Typography } from '@mui/material';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloseIcon from '@mui/icons-material/Close';
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen';
import EditNoteIcon from '@mui/icons-material/AddComment';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import StopIcon from '@mui/icons-material/Stop';
import { CardView, Steps } from '../assistant/CardView';
import { LoadingOverlay } from '../assistant/LoadingOverlay';
import { Markdown } from '../assistant/Markdown';
import { keepModel, probeModel, releaseModelLater, useModelState } from '../assistant/nano';
import { warmUp, type ToolCall } from '../assistant/agent';
import { useAssistant, type Assistant, type ChatMessage } from '../assistant/useAssistant';

const LARGE_KEY = 'augur:ai:large';

export function AiAssistant() {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [large, setLarge] = useState(() => localStorage.getItem(LARGE_KEY) === '1');
  const [draft, setDraft] = useState('');
  const chat = useAssistant();
  const { phase } = useModelState();

  useEffect(() => {
    if (!open) return;
    void probeModel();
    keepModel();
    return releaseModelLater;
  }, [open]);

  // Load as soon as the panel opens, so the wait overlaps with typing. A
  // model that isn't on this machine yet is not fetched without being asked.
  useEffect(() => {
    if (open && phase === 'idle') void warmUp().catch(() => undefined);
    // Not on a later return to 'idle': that is a failed load, and retrying
    // in a loop would only pile onto the memory pressure behind it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase === 'checking']);

  const resize = (next: boolean) => {
    setLarge(next);
    localStorage.setItem(LARGE_KEY, next ? '1' : '0');
  };
  const close = () => setOpen(false);
  const panel = <Panel chat={chat} draft={draft} setDraft={setDraft} large={large} onResize={resize} onClose={close} />;

  return (
    <>
      <Tooltip title={t('ai.openTooltip')}>
        <IconButton
          ref={button}
          onClick={() => setOpen(true)}
          aria-label={t('ai.openTooltip')}
          sx={{ color: open ? 'primary.main' : 'inherit' }}
        >
          <AutoFixHighIcon />
        </IconButton>
      </Tooltip>
      {large ? (
        <Dialog
          open={open}
          onClose={close}
          maxWidth={false}
          slotProps={{ paper: { sx: { width: 'min(860px, calc(100vw - 48px))', height: 'min(820px, calc(100vh - 64px))', m: 0 } } }}
        >
          {panel}
        </Dialog>
      ) : (
        <Popover
          open={open}
          anchorEl={button.current}
          onClose={close}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: {
                mt: 1,
                width: 420,
                maxWidth: 'calc(100vw - 24px)',
                height: 'min(600px, calc(100vh - 88px))',
                borderRadius: 2,
                overflow: 'hidden',
              },
            },
          }}
        >
          {panel}
        </Popover>
      )}
    </>
  );
}

interface PanelProps {
  chat: Assistant;
  draft: string;
  setDraft: (v: string) => void;
  large: boolean;
  onResize: (large: boolean) => void;
  onClose: () => void;
}

function Panel({ chat, draft, setDraft, large, onResize, onClose }: PanelProps) {
  const { t } = useTranslation();
  const { phase } = useModelState();
  const input = useRef<HTMLTextAreaElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);
  const off = phase === 'unsupported' || phase === 'unavailable';

  useEffect(() => {
    const id = window.setTimeout(() => input.current?.focus(), 80);
    return () => window.clearTimeout(id);
  }, []);

  // Follow the answer, unless the user scrolled up to read.
  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [chat.messages]);

  const submit = () => {
    const text = draft.trim();
    if (!text || chat.busy || off) return;
    setDraft('');
    pinned.current = true;
    void chat.send(text);
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Stack direction="row" alignItems="center" spacing={0.5} sx={{ pl: 2, pr: 1, py: 1, borderBottom: '1px solid var(--mui-palette-divider)' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h2" sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.25 }}>
            {t('ai.title')}
          </Typography>
          <Typography sx={{ fontSize: 11.5, lineHeight: 1.3, color: 'text.secondary' }}>{t('ai.subtitle')}</Typography>
        </Box>
        <HeaderButton label={t('ai.refresh')} disabled={chat.messages.length === 0} onClick={() => void chat.clear()}>
          <EditNoteIcon />
        </HeaderButton>
        <HeaderButton label={t(large ? 'ai.shrink' : 'ai.enlarge')} onClick={() => onResize(!large)}>
          {large ? <CloseFullscreenIcon /> : <OpenInFullIcon />}
        </HeaderButton>
        <HeaderButton label={t('ai.close')} onClick={onClose}>
          <CloseIcon />
        </HeaderButton>
      </Stack>

      <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <Box
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}
          sx={{ height: '100%', overflowY: 'auto', px: 2, py: 2 }}
        >
          <Box sx={{ maxWidth: 680, mx: 'auto', minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
            {chat.messages.length === 0 ? (
              <Welcome chat={chat} />
            ) : (
              <Stack spacing={2} role="log">
                {chat.messages.map((m) => (
                  <Message key={m.id} message={m} chat={chat} />
                ))}
              </Stack>
            )}
          </Box>
        </Box>
        <LoadingOverlay />
      </Box>

      <Box sx={{ px: 1.5, pb: 1.5, pt: 1 }}>
        <Stack
          direction="row"
          alignItems="flex-end"
          spacing={0.75}
          sx={{
            maxWidth: 696,
            mx: 'auto',
            p: 0.75,
            pl: 1.5,
            borderRadius: 1.5,
            border: '1px solid var(--mui-palette-divider)',
            transition: 'border-color 150ms ease',
            '&:focus-within': { borderColor: 'primary.main' },
          }}
        >
          <InputBase
            inputRef={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter also confirms a pinyin candidate; that one isn't ours.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={off}
            placeholder={off ? t('ai.statusUnsupported') : t('ai.placeholder')}
            multiline
            maxRows={large ? 10 : 5}
            sx={{ flex: 1, py: 0.5, fontSize: 14, '& textarea:focus-visible': { outline: 'none' } }}
          />
          {chat.busy ? (
            <IconButton size="small" aria-label={t('ai.stop')} onClick={chat.stop} sx={sendSx}>
              <StopIcon sx={{ fontSize: 18 }} />
            </IconButton>
          ) : (
            <IconButton size="small" aria-label={t('ai.send')} onClick={submit} disabled={!draft.trim() || off} sx={sendSx}>
              <ArrowUpwardIcon sx={{ fontSize: 18 }} />
            </IconButton>
          )}
        </Stack>
      </Box>
    </Box>
  );
}

const sendSx = {
  width: 32,
  height: 32,
  color: 'primary.contrastText',
  bgcolor: 'primary.main',
  '&:hover': { bgcolor: 'primary.dark' },
  '&.Mui-disabled': { bgcolor: 'action.disabledBackground', color: 'action.disabled' },
} as const;

function HeaderButton({ label, children, ...rest }: { label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton size="small" aria-label={label} sx={{ '& svg': { fontSize: 18 } }} {...rest}>
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

function Message({ message: m, chat }: { message: ChatMessage; chat: Assistant }) {
  const { t } = useTranslation();
  if (m.role === 'user') {
    return (
      <Box sx={{ alignSelf: 'flex-end', maxWidth: '85%', px: 1.5, py: 0.9, borderRadius: 1.5, bgcolor: 'action.selected', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {m.content}
      </Box>
    );
  }
  const working = m.steps?.find((s) => s.result === undefined);
  return (
    <Stack spacing={1.25} sx={{ fontSize: 14, lineHeight: 1.6 }}>
      {m.steps && <Steps steps={m.steps} />}
      {m.content && <Markdown text={m.content} />}
      {m.streaming && !m.content && (
        <Typography role="status" sx={{ fontSize: 13, color: 'text.secondary', animation: 'augur-think 1.4s ease-in-out infinite', '@keyframes augur-think': { '50%': { opacity: 0.45 } } }}>
          {t(`ai.doing.${working ? working.tool : m.steps ? 'answer' : 'route'}`)}
        </Typography>
      )}
      {m.card && <CardView message={m} chat={chat} />}
    </Stack>
  );
}

// Quick actions name their tool outright, so they don't depend on the
// router — and the ones that need no model work even while it loads.
const QUICK: Array<{ key: string; call: ToolCall }> = [
  { key: 'clean', call: { tool: 'clean_tabs', query: '' } },
  { key: 'group', call: { tool: 'group_tabs', query: '' } },
  { key: 'recap', call: { tool: 'browsing_stats', query: '', args: { period: 'today', site: '', show: 'most_time' } } },
  { key: 'save', call: { tool: 'save_workspace', query: '' } },
];
const EXAMPLES = ['stats', 'find', 'quiz'];

function Welcome({ chat }: { chat: Assistant }) {
  const { t } = useTranslation();
  const { phase, error } = useModelState();
  if (phase === 'unsupported' || phase === 'unavailable') {
    return <Notice title={t(`ai.${phase}Title`)} body={t(`ai.${phase}Body`)} />;
  }
  if (phase === 'downloadable') {
    return (
      <Notice title={t('ai.download.title')} body={t('ai.download.body')}>
        <Button variant="contained" onClick={() => void warmUp().catch(() => undefined)}>
          {t('ai.download.start')}
        </Button>
      </Notice>
    );
  }
  if (phase === 'idle' && error) {
    return (
      <Notice title={t('ai.loadFailed')} body={error}>
        <Button variant="outlined" onClick={() => void warmUp().catch(() => undefined)}>
          {t('ai.retry')}
        </Button>
      </Notice>
    );
  }
  return (
    <Box sx={{ my: 'auto' }}>
      <Typography sx={{ fontSize: 17, fontWeight: 600 }}>{t('ai.welcomeTitle')}</Typography>
      <Typography sx={{ mt: 0.5, fontSize: 13, color: 'text.secondary', maxWidth: '46ch' }}>{t('ai.welcomeBody')}</Typography>
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ mt: 2 }}>
        {QUICK.map(({ key, call }) => (
          <Chip key={key} variant="outlined" label={t(`ai.quick.${key}`)} onClick={() => void chat.send(t(`ai.quick.${key}`), call)} sx={{ height: 30, fontSize: 13 }} />
        ))}
      </Stack>
      <Typography sx={{ mt: 3, mb: 0.5, fontSize: 12.5, color: 'text.secondary' }}>{t('ai.examples')}</Typography>
      {EXAMPLES.map((key) => (
        <Box
          key={key}
          component="button"
          onClick={() => void chat.send(t(`ai.example.${key}`))}
          sx={{ display: 'block', width: '100%', px: 0, py: 0.6, border: 0, bgcolor: 'transparent', color: 'text.primary', font: 'inherit', fontSize: 14, textAlign: 'left', cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
        >
          {t(`ai.example.${key}`)}
        </Box>
      ))}
    </Box>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <Stack spacing={1} alignItems="center" sx={{ my: 'auto', textAlign: 'center' }}>
      <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
      <Typography sx={{ fontSize: 13, color: 'text.secondary', maxWidth: 340, pb: children ? 1 : 0 }}>{body}</Typography>
      {children}
    </Stack>
  );
}
