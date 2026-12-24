# Design · 设计

The visual identity, theme tokens and component decisions behind Augur. · Augur 的视觉、主题和组件决策。

---

## 1. Principles

Augur is a tool people see fifty times a day, so it is judged on how fast you find a tab. The page is one warm cream canvas: search, greeting, pins and suggestions on top; below them the tabs you have open, and beside those cleanup suggestions, workspaces and the stash. Lists sit on the canvas without boxes. Paper is for suggestion tiles and for things that float: menus, dialogs, the search field.

## 2. Colour

Cream, warm ink and coral. This palette is the brand: change layout and components freely, but don't add another hue. Tokens are in [`theme.ts`](../src/dashboard/theme.ts); components read CSS variables, so one component works in both schemes.

| Token | Light | Dark |
|---|---|---|
| Canvas | `#F5F2EB` | `#1B1815` |
| Paper | `#FCFAF5` | `#262220` |
| Text | `#1F1E1B` | `#F1ECE2` |
| Secondary text | text at 62% | text at 62% |
| Primary (coral) | `#C2410C` | `#E58660` |

- **Coral** is the mark, the primary action, the current selection, and data marks in Insights.
- Text is at least 4.5:1 on its background.
- Pin and suggestion icons sit on a white plate, or a black GitHub mark would disappear in dark mode.

## 3. Type

The system sans, one family (`system-ui`, `PingFang SC`, `Microsoft YaHei`). Titles are 26 / 18 / 15 px, rows 13.5 px, details 12–12.5 px. Counts and times use tabular figures (`.augur-num`). The exception is the wordmark, in Italiana.

## 4. The mark

48 coral lines from one point, a fluff ball. [`icon.svg`](../public/icons/icon.svg) is the source; [`scripts/icons.mjs`](../scripts/icons.mjs) renders the PNGs. [`AugurMark.tsx`](../src/dashboard/components/AugurMark.tsx) draws it in the header, and [`MagicBall.tsx`](../src/dashboard/components/MagicBall.tsx) is the 3D one beside the greeting: 80 struts on a Fibonacci sphere that turn as if the cursor were dragging them.

## 5. Components

### Open tabs

[`TabWall.tsx`](../src/dashboard/components/TabWall.tsx). The median heavy user has about 55 tabs open, most of them stale.

- **Columns, not cards.** Groups flow into as many 320 px columns as fit. Sites with a single tab share one group: a box each made most of the page empty.
- **A row at rest shows how long it has been ignored.** On hover or keyboard focus that gives way to pin and close, and the icon to a checkbox. Where there is no hover, everything shows.
- **Suggestions are marked, never ticked.** A brush icon marks tabs Augur thinks are done with; "Select N suggested" ticks them. They used to come pre-ticked with a glow: in one real log that was shown 260 times and led to one cleanup, and most suggested sites were used again.
- The selection bar sticks under the header, so it is in reach from the fiftieth row.
- Keyboard: arrows move, Space selects, Enter switches, Delete closes, ⌘A selects all. On a row's own button, Space and Enter press that button.

### Declutter

[`DeclutterDialog.tsx`](../src/dashboard/components/DeclutterDialog.tsx) lists every stale tab by tier. Only "never viewed" and "over a week" come ticked.

### OracleHint

A capsule at the top of a new tab, only when the model is confident. The best guess is in the middle and selected; ←/→ moves, Enter opens, Esc dismisses. Chrome keeps focus in the address bar, so the keys work only after a click on the page.

### Augur AI

A 420 px panel under the wand button; the enlarge button turns the same conversation into an 860 px window. Your messages sit in a neutral bubble, answers are plain text, tool results are cards.

- **Cards never act on their own.** Close, stash, group and save are buttons, nothing is preselected, and closing or grouping can be undone. Deleting history can't, so it asks once more, in the error colour, and says what goes.
- **Tool calls are visible.** Each one is a line above the answer; opening it shows the arguments the model chose and the text it got back.
- **Cold load.** The conversation is blurred behind the mark, whose rays light up as the model loads. The Prompt API reports no progress, so it is an estimate from this machine's earlier loads and stops short of 100% until the model answers. The composer stays usable.

### Pins

Drag to reorder. With "Smart sort" on, the order follows the time of day; it pauses for six hours after a manual drag.

## 6. Motion

Hover and selection change in 120–150 ms. Only OracleHint has an entrance (440 ms) because it arrives unasked. Nothing animates on page load, and `prefers-reduced-motion` turns the rest off.

## 7. Layout

Content is capped at 1800 px. From 1200 px up, the lower part is the tab list plus a 320 px side column; below that the side column moves under the list. Insights run full width at the bottom.

## 8. Languages

`en` and `zh`, in [`src/dashboard/i18n/`](../src/dashboard/i18n/). The switch is in Settings → General. The extension's name and description are in [`public/_locales/`](../public/_locales/).

## See also

- [ARCHITECTURE.md](./ARCHITECTURE.md): how the components hang together
- [CONTRIBUTING.md](./CONTRIBUTING.md): conventions for new components
