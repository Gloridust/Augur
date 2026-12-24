// What a tool is. Each one is self-contained: what the model reads to pick
// it, what the model fills in, and the code that runs. The loop in ./agent
// knows nothing about any particular tool.
import type { Card } from './cards';
import type { PageHit } from './lookup';

export type Translate = (key: string, opts?: Record<string, unknown>) => string;
export type Args = Record<string, string | number>;

export interface ToolContext {
  text: string; // the user's message
  t: Translate;
  signal: AbortSignal;
  shown: PageHit[]; // the pages last listed in this conversation: "these"
  // Shows part of a slow result early. `update` gets the card as it is now,
  // since the user may already have clicked on it.
  progress(update: (card: Card | undefined) => Card): Promise<void>;
}

export interface ToolResult {
  // What the model gets back, to answer from. A tool whose card says it all
  // (a quiz) leaves it out, and no sentence is written.
  content?: string;
  card?: Card;
  // Nothing to build on: answer now instead of trying other tools.
  empty?: boolean;
}

export interface Tool<A extends Args = Args> {
  name: string;
  description: string;
  // Arguments beyond the search words picked along with the tool (`query`):
  // a flat JSON schema, with the instructions for filling it in.
  parameters?: { properties: Record<string, object>; required: string[]; guide: string; examples: Array<[string, Args]> };
  // What the arguments depend on besides the message.
  context?(ctx: { shown: PageHit[] }): string;
  // Has no use for search words.
  noQuery?: boolean;
  // Tools that can take this one's result further. The model decides whether
  // to; without this it is not asked.
  then?: string[];
  // Ends the turn: the next move is the user's, on the card. Tools never
  // change anything themselves; closing, grouping and saving are buttons.
  final?: boolean;
  execute(args: A & { query: string }, ctx: ToolContext): Promise<ToolResult>;
}

export interface Step {
  tool: string;
  args: Args;
  result?: string;
}
