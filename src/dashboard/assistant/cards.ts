// What a tool shows. Cards are plain data: they live in chrome.storage.session
// with the messages, so every open dashboard renders the same card in the
// same state.
import type { CleanupFeatures } from '../../shared/types';
import type { PageHit } from './lookup';

export interface TabRow {
  tabId: number;
  title: string;
  url: string;
  icon?: string;
  note: string;
  // Present when the cleanup model proposed it — sent back as feedback.
  cleanup?: { reason: string; features: CleanupFeatures };
}

export interface QuizQuestion {
  question: string;
  options: string[];
  answer: number;
  why: string;
  picked?: number;
}

export interface StatsCard {
  kind: 'stats';
  show: 'most_visited' | 'most_time' | 'hours' | 'days' | 'total' | 'compare';
  start: number;
  end: number;
  only?: string[]; // the sites it is limited to
  focusMs: number;
  visits: number;
  sites: number;
  rows: Array<{ label: string; focusMs: number; visits: number }>;
}

export type Card =
  | { kind: 'pages'; source: 'tabs' | 'history'; items: PageHit[] }
  | { kind: 'search'; query: string; wiki?: 'loading' | 'done' | 'none' }
  | { kind: 'clean'; rows: TabRow[]; result?: { action: 'closed' | 'stashed'; rows: TabRow[]; undone?: boolean } }
  | { kind: 'groups'; groups: Array<{ topic: Topic; tabs: TabRow[] }>; result?: { groupIds: number[]; tabIds: number[]; undone?: boolean } }
  | { kind: 'saveWorkspace'; name: string; count: number; saved?: boolean }
  | { kind: 'workspaces'; items: Array<{ id: number; name: string; count: number; domains: string[] }> }
  | StatsCard
  | { kind: 'quiz'; topic: string; questions: QuizQuestion[] }
  | { kind: 'choices'; options: string[]; picked?: string }
  | { kind: 'sources'; items: Array<{ title: string; url: string }> };

export const TOPICS = ['work', 'dev', 'ai', 'docs', 'social', 'video', 'shopping', 'news', 'learning', 'other'] as const;
export type Topic = (typeof TOPICS)[number];
