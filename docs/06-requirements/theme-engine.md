# Theme Engine — Component Requirements

*Frame styles become full themes · Derived from ADR 0009 (frame-style theme engine) and the "KRNL0 Reimagined" design drafts*

Today a frame style (Classic, Synthesizer, Telemetry, Nuclear (id `krnl-dock`), Blueprint, Macintosh, Submarine) only paints chrome around the mother row. The components inside look the same in every style, child nodes on the canvas never pick up a style's tokens, and about 80 colour literals inside components ignore themes entirely. This document specifies the engine that lets every frame style skin every component from one manifest, and adds a new **Pro** frame style. **Classic stays the default and keeps today's green look unchanged.**

---

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | Every frame style declares a `ThemeManifest` (tokens per mode, component variants, slots, fonts). The manifest lives on its `DOCK_REGISTRY` entry; there is no second registry. |
| F2 | `applyFrameTheme(id, mode)` writes the manifest's tokens as CSS custom properties on `<html>` using the token names components already read (`--paper`, `--ink*`, `--acid`, `--rust`, `--cyan`, …) plus new `--k-*` tokens for values that were previously hard-coded. Because the tokens sit on `<html>`, mother nodes **and** child canvas nodes (task, text, image) inherit them. |
| F3 | The Classic manifest reproduces today's look exactly: every new `--k-*` token defaults to the literal it replaces (each component fallback equals its Classic value). Classic stays `DEFAULT_DOCK_STYLE`. Deliberate exceptions, asked for by the owner: the Calendar's grid and today tokens (`--k-cal-grid`, `--k-cal-today`, Decision 55) and Analytics following the theme (`--k-an-*` themed set, Decision 57). |
| F4 | A new frame style `pro` ("Pro · matte graphite") ships: neutral graphite surfaces, one lit acid accent, matte panels. Amended 2026-11-03: Pro has a light mode too (light-grey panels, graphite ink, the lime kept as a fill), so choosing Light on Pro stays on Pro instead of switching to the default style. The default style (id `classic`) is shown as "Paper · Cream & lime"; `krnl theme frame paper` is an alias. |
| F5 | `sys theme frames` lists every frame style (id, label, modes, active marker). `sys theme frame <id>` switches the frame style in the open window. `sys theme show` reports both `theme` (light/dark) and `frame`. All three support `--json`. |
| F6 | The Clock dial renders the same feature set in every style: task arcs (outer lane), pomo session arcs (inner lane: done / running / remaining), 60 ticks, numerals with 12 highlighted, now-pointer, hour/minute/second hands, hub, HH:MM readout. A style only changes appearance through `components.clock` params. |
| F7 | `components.pomo.face` is the default Timer face for a style. It is used only when the node has no face of its own; a face the user picked in Pomo settings always wins. |
| F8 | The terminal's xterm colours come from the manifest (`components.terminal.xterm`) and update live when the frame style or mode changes, without remounting the terminal. |
| F9 | `slots.panelToggles` decides where the Station panel toggles render: `'row'` (today's separate toolbar row), `'topbar'` (inside the TopBar), or `'chrome-top'` (inside the style's own top chrome). When it is not `'row'`, the separate toolbar row is not rendered. |
| F10 | Fonts a style needs are bundled with the app and loaded only while that style is active; nothing is fetched from the network at runtime. |
| F11 | Component bodies use plain surface tokens; textures (scanlines, brushed metal, wood grain, grids) are confined to chrome and the canvas background. |
| F12 | Switching frame style or mode never loses component detail: every control, readout and menu a component has in Classic is present in every other style. |
| F13 | **Accent colour** (owner, 2026-11-24: "change any color instead of the app's green, and a reset for the default KRNL0 green"). Settings → General → Appearance has eight swatches, a field for any colour (`#rrggbb`, `#rgb` or a swatch name) and **Reset to KRNL0 green**. The accent is written on `<html>` after the frame style's tokens (`--acid`, its glow and faint tints, `--acid-ink`, `--accent-on-dark`, `--term-acid`, the primary button), so it holds in every style and mode; on light paper text in the accent is a deeper shade of it. A colour too dark for the dark text drawn on it (contrast below 4.5:1 against near-black) is refused with a reason. Kept per device; other open windows (the pocket timer) follow at once. CLI: `krnl theme accent <#rrggbb|name|reset>`. |
| F13a | **The picker never snaps** (owner, 2026-12-08: "this menu is very bugged, changing colour snapping"). While the picker is open it keeps its own place: a pick is never read back into it (that moved the knob after you let go, and a grey lost its hue to red). The area of the colour field too dark for the dark text on the accent is shaded below a dashed edge, and the knob stops at that edge while you drag (brightness raised; where even full brightness is too dark, colour is taken out); what you let go of is exactly what is saved. The preview follows the knob. A change made elsewhere (Reset, the terminal, another window) is still followed. Minimal and steady (owner: "minimize, why so much clutter, why does the line under it get bigger"): the field, the hue bar, the eight presets and the hex field with Reset, nothing else (no note, no preview row, no dashed edge), at one fixed width (276 px) that never changes; the field is as wide as the hue bar. |
| F14 | **Font** (owner, 2026-12-08: "a choice to change the font as the user wants from his local fonts library"). Settings → General → Appearance → Font opens a searchable list of the font families installed on this computer (the Local Font Access API, `queryLocalFonts`), each drawn in itself, with **Default** first; when the system does not share its fonts a name can be typed. The family replaces the words' fonts (`--font-sans`, `--font-read`) in every style, Pixel included (a stylesheet with !important); times and numbers keep `--font-mono`. A name is limited to letters, digits, spaces and `- _ . & ' ( ) +` (at most 80), so it cannot break the stylesheet. Kept per device (a font here may not exist on the phone); other open windows follow. CLI: `krnl theme font <name|default>` (`themes/appFont.ts`, `TopBar/FontPicker.tsx`). |
| F20 | **Two 2026 themes, light and dark: Tonal (the default) and Digital (id `cinema`)** (owner, 2026-12-09). Earlier passes (Apple and Google copies; a starfield; five recolours: "you're just changing colours and calling them themes") were replaced by two whole looks. Ids `tonal`, `cinema`, offered first in Settings → General → Appearance beside Pro and Paper and by `krnl theme frame <id>`; `DEFAULT_DOCK_STYLE` is `tonal`. Lagoon, Studio and Ink are gone; a saved one opens as Tonal. Neither theme has a colour of its own: the accent starts as KRNL0 green and the person's accent wins, kept to the main action's icon or fill, today, now and the selection. Each window has its own colour dot. Tokens in `themes/manifests.ts`, the look in `styles/themes-2026.css`. |
| F21 | **Digital**, id `cinema` (owner: "call it Digital and make it with sharp edges, on all nodes, tasks, all corners"; the feel of Logic Pro, not its faders): every corner square (windows, cards, keys, tags), charcoal panels `#232323` set close on a black seam, 32 px header strips, 11–12 px system type, 4–6 px corners, flat keys that light on hover, a main key whose icon is lit in the accent, the window switches in a recessed display in the top bar, the Timer's figures and the dial's time in a recessed display (drawn with a spread shadow so the face keeps its size), each window a track colour, each calendar block filled with its own colour like a region. |
| F22 | **Tonal** (soft shapes on a calm dark): a near-black ground `#0b0c0e` with the windows a clearly lighter grey `#1c1d21`, 26 px windows, full pills, round icon keys (a key with words grows to fit it; the week arrows fit their row), a light pill for the main action, the add field as a pill of its own (the Timer's buttons sit on the window), Roboto Flex, a wide Timer face, events and plans as tonal containers of their own colour. |
| F23 | **One family of corners** (owner: "different kinds of angles"; apple-design concentric corners). Tonal: windows, cards and frames share one curve (26 / 22 px), every control inside is a pill or a circle, and a tile inside a card is the card's curve minus its gap (event date tile 22 − 10 = 12 px). Digital: every corner square. |
| F24 | **Colours you pick never change with the theme** (owner, 2026-12-09: "if I set a colour and change the theme, the colour changes"). A colour picked for a task, event, habit, tag or linked calendar is a name; it is drawn from `--pick-<name>` (tokens.css), which no theme sets, instead of the theme's own `--rust`, `--acid`… Built-in tags read fixed colours too, and a tag saved as `var(--rust)` reads `var(--pick-rust)` (`fixedTagColor`). Calendar blocks carry their colour as `--tone` so a theme draws them its way without changing the colour. A new event or habit with no colour takes the one used least (`nextColor`), so a calendar is not all one colour. |
| F25 | **A bigger Clock in the same window** (owner, 2026-12-09: "the clock looks really small … maximise the clock without the node size"). The dial's drawing box hugs what is drawn (it was a fixed 240 around a 172 face, a sixth empty), and when the window is wide the plan list sits beside the dial (`clock-stage[data-wide]`), so the dial takes the full height; a tall window keeps the list under it. |
| F26 | **The any-time strip shows an icon** (owner, 2026-12-09), in every theme: a clock with a dotted rim instead of the words ANY TIME; its tooltip and label still say "Any time". |
| F27 | **Warning colour from the palette** (owner: "the red is a bad look"): overdue and the clock's 12 use each theme's own warm tone (Tonal `#ecb877`, Cinema `#f5b955`); the time now is the accent in Tonal and a white playhead in Cinema. |
| F28 | **Each theme has its own Timer** (owner, 2026-12-09: "maybe a digital clock look"; "a more rounded timer for Tonal, so each theme has its own"). The manifest's `components.pomo.digits` says how the figures are drawn: `segments` (Digital: a seven-segment display, `SegmentTime`, lit segments in the text colour straight on the window, the unlit ones faintly behind; owner: no panel behind them) or `pill` (Tonal: round Nunito figures in a still soft pill, `PillTime`). Nothing in the Timer moves but the figures: no progress ring, and the colon never blinks in any face (owner: "the two dots changing opacity, just too much"). |
| F29 | **Light and dark for both** (owner: "white mode triggering another theme"). Tonal and Digital have a light and a dark token set; choosing Light keeps the theme. `themes-2026.css` has no fixed colour: every colour is a `--k-*` token defined in both modes (`themes2026.test.ts` checks it). |
| F30 | **No text on its own colour** (owner: "white on white"). The time-now label in the Calendar takes `--k-now-ink` (dark on a light now-line, white on a dark one); the status bar's labels and values follow the theme's text (`--k-status-label`, `--k-status-value`, `--k-status-ok`), so they read in light mode. |
| F31 | **One contract for everything that floats** (owner, 2026-12-09: "you did not adjust the window popups for themes … make it clean and SOLID so new themes are easier"). Cards, menus, pickers and small dialogs read nine tokens through `ui/surface.ts` (`SURFACE`, `floatingSurface`, `popRadius`, `popRadiusSm`, `ctlRadius`): `--k-pop-bg`, `--k-pop-line`, `--k-pop-shadow`, `--k-pop-radius`, `--k-pop-radius-sm`, `--k-pop-fill`, `--k-pop-ctl`, `--k-pop-sel`, `--k-ctl-radius`. Each falls back to what the older styles always had, so Pro and Paper are unchanged; a new theme styles every popup by setting these in its manifest, never by editing a component. Tonal: a raised soft surface with pills inside; Digital: square panels on a seam. The Tonal Timer's round figures are centred on their measured ink (0.025 em low in the line), the colon raised 0.11 em; Digital's unlit segments are 3 % ink. |

---

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | Switching frame style applies within one animation frame and needs no reload or remount of nodes. |
| NF2 | After migration, node components contain no hard-coded hex/rgba colours except those on an explicit allowlist (habit/task tone palettes that are data, not theme). A unit test enforces the allowlist. |
| NF3 | The manifest contract is strictly typed (`ThemeManifest`, `ThemeTokens`); adding a style is one registry entry plus one manifest file. |
| NF4 | Works offline; no runtime network request for fonts or assets. |
| NF5 | `npm run typecheck` reports 0 errors and `npm test` is green at the end of every phase. |
| NF6 | Text meets WCAG AA (4.5:1, 3:1 at 18px+) against its real surface in every style and mode, measured on the live renderer. Exempt: disabled controls, decorative glyphs. Acid used as text goes through `--acid-ink`; text on the accent through `--ink-on-bright`. |
| NF7 | Light/dark and frame-style switches reveal the new look in one View Transition frame (circle from the pointer), with an instant fallback under `prefers-reduced-motion`. A dark-only style shows dark without overwriting the saved light/dark preference. |

---

## Use Cases

**UC-T1 — Switch frame style from the picker**
Actor opens the Frame-style picker in the left dock and picks Pro. The chrome changes, and every mother node and child node re-skins immediately.

**UC-T2 — Switch frame style from the CLI**
The assistant (or a user in the terminal) runs `sys theme frame synthesizer`. The open window switches to Synthesizer. `sys theme show --json` returns `{ "theme": "dark", "frame": "synthesizer" }`.

**UC-T3 — Keep the original look**
Actor picks Classic. The app looks exactly as it did before the engine existed (the original green theme).

**UC-T4 — Personal Pomo face survives a style change**
Actor set their Pomo face to ASCII in settings, then switches to Telemetry (whose default face is LCD). The Pomo node keeps ASCII.

**UC-T5 — Panel toggles inside the chrome**
In Station mode with Pro active, the panel toggles sit in the TopBar and no separate toolbar row is drawn.

---

## User Stories

- As a user, I want each frame style to restyle the components too, so a style feels like one coherent instrument rather than a frame around the same cards.
- As a user, I want the original green look to stay available, so a new style never takes away the one I know.
- As a user, I want the clock to show my tasks and pomo sessions in every style, so switching style never hides information.
- As the assistant, I want `sys theme` commands, so I can switch and inspect the frame style without the mouse.

---

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Frame-style theme engine

  Scenario: F1 — every frame style has a manifest
    Given the dock registry
    Then every entry has a manifest with tokens for each supported mode

  Scenario: F2 — tokens are applied on the document root
    When applyFrameTheme("pro", "dark") runs
    Then <html> has the CSS custom property "--paper" set to the Pro page colour
    And <html> has data-dock="pro"

  Scenario: F3 — Classic keeps today's look
    When applyFrameTheme("classic", "dark") runs
    Then every "--k-*" token equals the literal it replaced
    And <html> has no data-dock attribute

  Scenario: F4 — Pro frame style exists
    Then the dock registry contains "pro" with label "Pro", with light and dark modes

  Scenario: F5 — CLI lists and switches frame styles
    When I run "sys theme frames --json"
    Then the result lists 8 frame styles including "classic" and "pro"
    When I run "sys theme frame pro" with a renderer window open
    Then the renderer receives cli:dispatch "theme.frame" with value "pro"
    When I run "sys theme frame nope"
    Then the command fails with "Unknown frame style: nope"

  Scenario: F6 — clock features are identical across styles
    Given any frame style
    When the clock dial renders at 17:06 with 4 scheduled tasks and a running pomo
    Then it draws 4 task arcs, the pomo arcs, 60 ticks, 12 numerals, a now-pointer, 3 hands and a "17:06" readout

  Scenario: F7 — a user's Pomo face wins over the style default
    Given a Pomo node with config.face "ascii"
    When the frame style switches to "telemetry" whose default face is "lcd"
    Then the Pomo node renders the "ascii" face

  Scenario: F8 — terminal colours follow the style
    Given an open terminal
    When the frame style switches to "pro"
    Then the xterm theme background equals the Pro manifest terminal background

  Scenario: F9 — panel toggles move into the top bar
    Given Station mode and frame style "pro"
    Then the station panel toggles render inside the TopBar
    And no separate station toolbar row is rendered

  Scenario: F10 — fonts are local
    When frame style "krnl-dock" is active
    Then its fonts load from bundled files and no network font request is made

  Scenario: F13 — the accent replaces the green, and Reset brings it back
    Given frame style "pro" in dark mode
    When the user picks the blue swatch in Settings
    Then <html> has "--acid" set to "#6aa8ff"
    When the user types "#111111"
    Then it is refused as too dark and the accent stays blue
    When the user presses "Reset to KRNL0 green"
    Then <html> has "--acid" set to "#c9f158"

  Scenario: F12 — no detail is lost
    Given frame style "pro"
    Then the Pomo node still shows its gear, cycle counter and session pips
    And the Todo node still shows overdue markers and the W·B·Tm breakdown
```

---

## Delivery phases

| Phase | Scope |
|---|---|
| 1 | Engine core (F1, F2, F3), Pro manifest (F4), CLI (F5), first literal sweep, tests |
| 2 | Clock parity (F6), Pomo face defaults + new faces (F7), xterm theme (F8) |
| 3 | Panel-toggle slot (F9), local fonts (F10), component backgrounds (F11) |
| 4 | Per-style component skins for the six legacy styles, one style per commit (F12) |
| 5 | Readability pass (NF6), look-switch transition and preference fix (NF7), tactile top-bar buttons |

*Last updated: 2026-11-01 — phase 5 readability and transitions*
