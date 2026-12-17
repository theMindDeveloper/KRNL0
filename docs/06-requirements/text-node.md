# TextNode — Component Requirements

*Phase 5 · React Flow migration · Derived from PRD v0.6.0, Decision 4, Decision 13, Decision 21, and LifeOS Whiteboard reference*

---

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | TextNode renders `state.text` inside a body element with class `.text-body`. When `state.text === ''`, the body shows a placeholder `"write..."` in `var(--ink-4)` |
| F2 | A single click only selects the node (and lets it be dragged). Double-clicking the body (or Enter / F2 on the selected node) switches it into edit mode: an editor (a contenteditable, F12) replaces the body, autofocuses, and places the caret at the end of the existing text, and the style bar (note / sticky / shapes / colours) shows above it. Edit mode ends on a click elsewhere, Escape, another selection, or the start of a drag. The same rule holds for every canvas item with a toolbar (`src/renderer/store/editMode.ts`): never a toolbar on plain selection |
| F3 | While editing, typing updates a local `draft` value. After 400 ms of no keystrokes OR on `blur`, the component dispatches `text.setText` with `{ text: draft }` |
| F4 | Pressing `Escape` while editing restores the pre-edit text and exits edit mode. If the 400 ms autosave already wrote part of the edit, Escape dispatches one `text.setText` with the pre-edit text; otherwise it dispatches nothing |
| F5 | A `<NodeResizer>` is rendered with `isVisible={selected}`, `minWidth=180`, `minHeight=80`, `maxWidth=800`, `maxHeight=2000`. On `onResizeEnd`, dispatch `text.setSize` with `{ width, height }` (rounded integers) |
| F6 | When `state.width` / `state.height` are absent, the node renders with default width 260 px and min-height 120 px |
| F7 | **Text is just text** (owner, 2026-12-17; it was a dashed card in a serif face): no background, no border, the app's own font (`--font-read`, so a font picked in Settings applies) at 18 px, as tall as its words. A thin line shows its box only on hover, while selected and while writing. Sticky notes and shapes keep their look |
| F8 | Shapes have a connection dot on each side (`isConnectable={true}`). **Plain text and sticky notes have none** (owner, 2026-12-17): no dots, a wire dropped on one is refused, and `krnl edge add` refuses it too. A wire a text or a sticky note already had is kept in the board but not drawn; it is back when it becomes a shape |
| F9 | `sys text add [--text "..."] [--at x,y]` creates a TextNode and persists it to `board.json`; `sys text set <id> --text "..."` mutates `state.text`; `sys text resize <id> --w N --h N` mutates size |

| F12 | **Formatting lies beside the words.** `state.text` stays the plain text; `state.marks` holds ranges that never overlap (`from`, `to`, bold, italic, underline, strikethrough, size, colour, highlight; colours are ids of the app's palette) and `state.align` the alignment. Marks are data, never HTML: everything read goes through `cleanMarks` (`TextNode/marks.ts`). `krnl text set` keeps the formatting of the words that stayed. Enter and pasting go in as plain text; Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+Z / Ctrl+Y work while writing |
| F13 | **A small text editor on right-click** (which right-click: F16; owner, 2026-12-17: "like Google Docs but small and on right click"; redesigned the same day): one bar beside the text (`ui/CanvasBar.tsx`), never on it, with font, size, bold, italic, underline, strikethrough, colour, highlight, alignment, back to plain, delete. **Your own words are the preview**: the font list is written in them, the colours and highlights are put on their first letters. What a key opens grows away from the text, or goes past it when there is no room. A frame's right-click uses the same bar, its colours drawn as small frames. It formats the selected words while you write, else the whole text, or every text picked. On a phone a long press opens it, with 40 px keys on two rows. CLI: `krnl text format <id> [--words "..."] [--bold on\|off] [--italic on\|off] [--underline on\|off] [--strike on\|off] [--color c\|none] [--highlight c\|none] [--font f\|none] [--size N\|none] [--align left\|center\|right] [--clear]` |
| F15 | **Fonts** (owner, 2026-12-17): the app's own, Rounded, Serif, Handwritten, Typewriter, Pixel, Stencil (`TextNode/fonts.ts`), for a whole text or some words. They come with the app and load the first time they are shown |
| F14 | **The sticky note's turn key** is a round key on a short stem over the note, in the app's popup surface. It stays upright, fills with the accent under the pointer, shows the degrees while it turns and lands on straight and on quarter turns within 3 degrees (Shift: 15-degree steps; arrow keys: 5; double-click: straight) |
| F16 | **Right-click is the thing, writing is its words** (owner, 2026-12-17: "right clicking the component itself should show you the settings of the component"). A right-click on a sticky note or a shape opens its own bar (`LookMenu.tsx`): just text, sticky note, rectangle, ellipse or diamond, and its colour, each drawn as the thing itself, Aa (its words) and delete; it changes every text picked. While you write in it (double-click, then select some or all of it), a right-click opens the text editor (F13). Plain text is only words, so it opens on those. Each bar has a key to the other (`ItemMenu.tsx`). A double-click shows no bar any more. CLI: `krnl text look` |

---

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | Typing latency is <16 ms — persistence is debounced 400 ms so each keystroke does NOT trigger a board save |
| NF2 | Click-to-edit must not fire when the user clicks a React Flow `<Handle>` or a NodeResizer handle |
| NF3 | All state mutations go through `onCommand`; the component does not write to the store directly |
| NF4 | Pure command handlers in `TextNode/commands.ts` contain no `any` types and no side effects |
| NF5 | The node round-trips: `load → save` produces byte-identical board.json (modulo `savedAt`) when no edit occurs |

---

## Use Cases

**UC-X1 — Create a text note**
Actor clicks the dock's Text button (or presses `N`). A new TextNode appears at the canvas center with placeholder visible.

**UC-X2 — Write text**
Actor double-clicks an empty TextNode body. A textarea appears. Actor types. After 400 ms (or blur) the text persists.

**UC-X3 — Cancel an edit**
Actor enters edit mode, types changes, then presses Escape. The text reverts to the pre-edit value.

**UC-X4 — Resize a text note**
Actor selects the node, drags the bottom-right resize handle. On release, the new size persists.

**UC-X5 — Connect a text note**
Actor drags from the right handle of a TextNode to the left handle of an ImageNode. A `link` edge is created and persisted.

**UC-X6 — Create via CLI**
Actor runs `sys text add --text "hello" --at 100,200`. A new TextNode with that text appears on the canvas.

---

## User Stories

- As a user, I want to write notes anywhere on the canvas so I can annotate my workspace.
- As a user, I want my notes to autosave so I never lose what I type.
- As a user, I want to undo an in-progress edit so I can change my mind freely.
- As a user, I want resizable notes so long passages don't truncate.
- As a user, I want to draw a visual link between a note and any other node so the relationship is explicit.
- As a user, I want CLI parity so Claude Code can add notes for me programmatically.

---

## Gherkin Scenarios (ATDD)

```gherkin
Feature: TextNode editable, resizable, connectable note

  Background:
    Given a TextNode is mounted with state { text: "" }

  Scenario: F1 — Empty state shows placeholder
    When the component renders
    Then a body element with class "text-body" is present
    And it contains the text "write..."
    And the placeholder color is var(--ink-4)

  Scenario: F2 — Double-click enters edit mode; a click only selects
    When the user clicks the ".text-body"
    Then the node is selected and no bar and no <textarea> are shown
    When the user double-clicks the ".text-body"
    Then a <textarea> is rendered in its place
    And the textarea has focus
    And the caret is at the end of the existing text
    And no bar is shown

  Scenario: F3 — Debounced autosave
    Given the node is in edit mode with draft ""
    When the user types "hello"
    And 400 ms pass without further input
    Then onCommand is called once with { type: "text.setText", text: "hello" }

  Scenario: F3b — Autosave on blur
    Given the node is in edit mode with draft "draft text"
    When the textarea loses focus
    Then onCommand is called with { type: "text.setText", text: "draft text" }
    And edit mode exits

  Scenario: F4 — Escape cancels
    Given the node is in edit mode with original text "before" and draft "modified"
    When the user presses Escape
    Then the textarea unmounts
    And the body shows "before"
    And onCommand is NOT called

  Scenario: F5 — Resize dispatches text.setSize
    Given the node is selected with width 260 and height 120
    When the user resizes via NodeResizer to width 400 height 200
    Then onCommand is called with { type: "text.setSize", width: 400, height: 200 }

  Scenario: F6 — Default size when state lacks width/height
    Given the node renders with state { text: "" } and no width/height
    Then the root element computed width is 260 px
    And the root element computed min-height is at least 120 px

  Scenario: F7 — Style at rest and on hover
    When the component renders without hover
    Then the root border style is "dashed"
    When the user hovers
    Then the root border style is "solid"

  Scenario: F8 — A sticky note has no connections
    Given a sticky note and a shape
    When I drag a wire from the shape onto the sticky note
    Then no wire is made

  Scenario: F13 — Format some words
    Given I am writing in a text and selected one word
    When I right-click it and pick bold and a colour
    Then only that word is bold and coloured
    And the text is the same for `krnl` and for an older KRNL0

  Scenario: F8 — Handles are connectable
    When the component renders
    Then a React Flow Handle with type "target" position "left" and isConnectable=true is present
    And a React Flow Handle with type "source" position "right" and isConnectable=true is present

  Scenario: F9 — sys text add creates a node
    Given an empty board
    When `sys text add --text "from cli" --at 100,200` runs
    Then board.json has a node with kind "text", state.text "from cli", position { x: 100, y: 200 }
```

---

*Last updated: 2026-05-12*
