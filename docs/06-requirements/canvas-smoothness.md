# Canvas Smoothness — Requirements

The owner (2026-11-23): moving around the Free canvas stuttered, and some
windows (the Calendar, text) flickered while it moved, "like a VA monitor".
Panning and zooming must feel smooth and steady at the monitor's refresh rate,
in Free and in the Station layouts that embed the canvas. Decision 65.

## Functional Requirements

- **F1** — The canvas viewport is one GPU layer for as long as the canvas is
  shown. A pan only moves that layer: nothing inside the canvas is drawn again
  and nothing switches on or off when a pan starts, pauses or ends.
- **F2** — Zooming stays sharp the whole way: the layer's hint is opacity, not
  transform (a `will-change: transform` layer keeps the scale it was drawn at,
  so a zoom stretched a soft picture that snapped sharp after: the owner saw a
  blur flicker on every wheel step). Nothing is switched on or off, and no
  redraw waits on a timer.
- **F3** — The viewport layer sits on whole device pixels. The remainder of
  React Flow's translate is taken back with the CSS `translate` property, so
  text does not shimmer while it slides between pixels.
- **F4** — The dot grid (minor every 32, major every 160 flow units, same
  sizes, colours and positions as before) is drawn once per zoom and slid by a
  GPU transform on pan, snapped to whole device pixels. `html[data-grid="off"]`
  still hides it.
- **F5** — Ending a pan or zoom does not re-render the canvas component: the
  saved viewport is read once as the starting point and persisted through a
  store subscription (500 ms debounce, Decision 7), not a React selector.

- **F6** — A class change anywhere in the app (a drag starting, a card being
  selected) never makes the browser re-check the whole page: no `:has()` in
  the renderer's CSS tests a class substring (`[class*=…]`, `[class^=…]`,
  `[class$=…]`); the one-line rule for controls names its wrap parts, the same
  list as the dev overflow guard.
- **F7** — While a mouse button is held, hovering a window does not re-render
  anything, and the embed guard class is set only when the page holds an
  iframe.

The owner reported lag again on 2026-12-08 (a 218 Hz screen: 4.6 ms per
frame). Traced in the built app on their board (off-screen rendering over the
DevTools protocol): nothing in the canvas code had regressed, but the app
repainted on most frames even at rest, and every pan and zoom frame paid for
it. Measured before → after on the same board: idle repaints 46 → 0 in 80
frames, main-thread time per pan frame 8.65 → 7.15 ms, dropped pan frames 4 → 1.

- **F8** — Nothing repaints on its own every frame. An endless animation never
  moves an element *inside* an SVG (Chromium never composites those: the
  Clock's sweeping second hand, its now-dot and plan-arc glow, and the Orb's
  swirl repainted on every frame). The Clock's second hand ticks once a second
  (set on the element, no React render, no CSS animation); the glow and dot are
  still; the Orb's swirl turns as an HTML element outside the canvas. Inside
  the canvas no element is given its own GPU layer (`will-change`, a transform
  animation): a layer there pulls every window above it onto layers too
  ("overlaps other composited content"), which slows every pan and zoom frame.
- **F9** — The minimap redraws its picture only when the windows change or the
  *Settings › Clock › Second hand* (owner, 2026-12-08): **Tick** (the default,
  as above) or **Sweep**, which moves the hand every frame, still set on the
  element (no CSS animation, no layer of its own); `krnl settings
  clock-seconds [tick|sweep]` (board field `clockSeconds`). Sweep is a small SVG laid over the dial and turned by a CSS animation (one turn a minute, started at the current second), so the GPU runs it with no work per frame; it is drawn again once the zoom rests (never soft) and after the window was hidden. The dial itself then draws no seconds hand. (A first Sweep rewrote the dial every frame: ~2 ms of layer work on every frame of the page, which made window drags stutter.) Reduced motion, and the Week view's small dials, tick.
  camera has rested for 200 ms; while the camera moves only its "you are here"
  box moves, by `transform`. React Flow's `<MiniMap>` fitted its picture to the
  camera, so every pan frame laid out and painted every window's rectangle.
  Drag on it pans, a click jumps there, scrolling on it zooms (as before).
  *Amended 2026-12-08 (owner: "the small map gets bigger and suddenly snaps
  back, and nodes are not showing at all"):* the picture is fitted to the
  windows only, never to the camera, so its scale does not change while you
  move; the camera box is clipped to the map and keeps a 4 px sliver on its
  edge when the camera is away from every window. The windows are read when
  React Flow's nodes array changes (its `nodeLookup` is changed in place, so
  the map never saw the windows get their sizes and stayed empty).
- **F10** — The shared frame loop (`rafBatcher`) runs only after something it
  tracks has changed — the camera, the canvas's place, the pointer — and stops
  after a frame with no change. A tracker for something not drawn (the hidden
  slot badge) is not registered, and a tracker writes a style only when the
  value changes.

Measured on the owner's 240 Hz screen (2026-12-08, 4.2 ms a frame): a pan ~4.3 ms of main-thread work a frame, a zoom 17–21 ms a frame, a window drag ~2 ms of script per pointer move.

Measured again on 2026-12-09 (owner: "25–35 % CPU, is that normal?"), real CPU per process on the owner's 241 Hz, 2560 × 1392 screen, Free canvas, nothing else running: idle 2 % of the 8-thread CPU (about 400 MB); a non-stop pan 22–27 % (renderer ~10 %, GPU process ~15 %); a non-stop zoom ~35 %. The cost is per frame × 241 frames a second, and is spent drawing the windows (hiding every window takes a pan to ~14 %). Switched off one at a time, the Orb's animation, the radio's hidden player, the Sweep hand, the minimap, the grid and the wires each changed nothing beyond the ±3-point noise, and a 3D viewport transform (skips the per-frame repaint under tracing) did not lower real CPU either, so none was changed. On a 60 Hz screen the same motion costs about a quarter.

- **F11** — Dragging a window re-renders the canvas at most once per frame: the moves a
  mouse reports while dragging (up to 1000 a second) are gathered and applied
  once per animation frame, the latest place per window; a drop, select or
  resize applies at once after them. Nothing searches the page on a drag step:
  the canvas portal (`StableViewportPortal`) finds its target once instead of
  running `querySelector` in a store selector on every store change, and the
  card carried toward a Calendar is looked up once per drag.
- **F12** — A zoom step changes as little as possible: the dot grid is drawn at
  one zoom and scaled by the GPU until the zoom is 12% away or rests for
  150 ms; resize handles are mounted only while the corner is near, the card
  selected, or a resize runs (React Flow re-scales every mounted handle on each
  zoom step, and an idle one was a GPU layer of its own). A `will-change:
  transform` hint during zoom was measured and did not stop the redraw in this
  Chromium, so it is not used. The grid layer is always scaled against the
  zoom its dots on screen were drawn at; it switches only once the redraw is
  on screen (it switched when the redraw was asked for, so for one frame the
  old dots were shown at the wrong scale: the grid jumped).
- **F13** — A mouse-wheel notch glides (owner, 2026-12-08: "the zoom is not
  smooth at all, maybe an animation will smooth it"). A notch sets where the
  zoom is heading (about 17% per notch) and the camera eases there over about
  60 ms (95% of the way), keeping the point under the pointer still. The first
  step is taken inside the wheel event, so the camera moves in the next frame
  drawn: the glide adds no input lag (owner: "huge input latency" with a
  150 ms glide that waited a frame before moving). Notches
  that come while it glides aim from where it is heading, so a fast spin is one
  zoom. Pressing on the canvas stops the glide; with reduced motion a notch
  applies at once. Trackpad pinch and Ctrl + wheel keep React Flow's own zoom
  (they already move in small steps). `components/Canvas/smoothZoom.ts`.
- **F14** — Nothing inside the canvas is scaled as drawn: no window, wire,
  overlay or decoration in it carries a transform hint (`will-change:
  transform`), at rest or while zooming. Such a layer keeps the scale it was
  drawn at, so it is soft after a zoom. Tried on 2026-12-08 for zoom speed
  (every window hinted while the zoom moved, sharp 200 ms after: GPU raster
  ~7 → ~1 ms a frame, frames 12.5 → 4.2 ms on a 240 Hz screen) and taken out
  the same day: the owner saw windows blurred ("remove this blur"); sharp text
  wins over zoom frame rate. The Free dock's helm wheel lost its permanent
  hint for the same reason.
  No blur effect anywhere in the app either (owner, 2026-12-08: "remove the
  blur effect"): no `blur()` filter and no blurred backdrop; panels are solid
  and scrims only dim (the command bar, the Orb's panels, the radial chooser,
  the phone bar, the Vapor timer's glow). `tests/unit/renderer/noBlur.test.ts`.
- **F15** — Every window sits on whole device pixels at rest (owner,
  2026-12-08: "everything inside Habits is blurred out", after zooming with
  + / -). Chromium draws a window that overlaps other canvas content as a GPU
  layer of its own; such a layer resting between whole pixels is smoothed like
  a resized picture, so its text and lines looked blurred, and which window
  it hit changed with every zoom level (the viewport itself was already on
  whole pixels, F3). Measured at 38 %: Habits at x = 523.273 smeared, at
  523.000 sharp. 120 ms after the zoom rests, and after windows move, appear
  or resize, each window gets a CSS `translate` under half a device pixel
  that lands position × zoom on a whole pixel (`installNodeSnap` in
  `Canvas/canvasLayer.ts`); a pan needs nothing.

## Non-Functional Requirements

- **NF1** — No change of layout or position at rest beyond sub-pixel rounding
  (under half a device pixel). Text on the canvas is drawn by the GPU layer at
  all times, so it keeps one kind of smoothing (greyscale, not ClearType); it
  no longer switches between the two while moving.
- **NF2** — A pan with pauses (trackpad, wheel, right-drag) shows no hitch at
  each pause and no flicker of text.
- **NF3** — Measured in the built app (middle-drag after 5 s idle): the canvas
  moves within 10 ms of the press, and no frame of a pan takes over 20 ms.
  v0.16.1: 26–59 ms and 5–7 such frames per drag; now 3–8 ms and none.

## Use Cases

- **UC-K1** — The user pans slowly across a board with a big Calendar, stopping
  and starting; it glides without hitches and the Calendar's text stays steady.
- **UC-K2** — The user zooms in on a note; it is soft while zooming and sharp a
  moment after the zoom stops, once.

## User Stories

- As a user, I want moving around the canvas to feel as smooth as my monitor
  allows, without anything flickering, so the board feels calm to work on.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Smooth canvas

  Scenario: F1 the viewport is always one layer
    Given the Free canvas is shown
    Then the canvas container has the class "krnl-canvas"
    And no class is added to it while the canvas pans

  Scenario: F2 zooming stays sharp
    Given the canvas viewport is a GPU layer with an opacity hint
    When the user zooms notch by notch
    Then each step is drawn at its own size (as sharp mid-zoom as at rest)
    And no class is set and no timer runs

  Scenario: F3 the layer lands on whole pixels
    Given a viewport translate of 10.3 px at device pixel ratio 1
    Then the correction is -0.3 px

  Scenario: F3 a canvas at a fractional place on the screen
    Given the canvas starts 0.5 px from the window's edge and a translate of 10 px
    Then the layer lands on a whole pixel (a correction of at most half a pixel)

  Scenario: F4 the grid slides instead of redrawing
    Given a viewport of x 170, y -30, zoom 1
    Then the grid layer sits at (-150, -30)

  Scenario: F6 no :has() tests a class substring
    Given the renderer's style sheets
    Then no :has() contains [class*=, [class^= or [class$=
    And the one-line rule's wrap parts equal the dev guard's WRAP_PARTS

  Scenario: F5 ending a pan does not re-render the canvas
    Given the canvas is mounted
    When the store viewport changes
    Then the viewport is saved once after 500 ms
```
