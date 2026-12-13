# Animation plans (2026-12-12)

From the motion audit of the Health and Analytics windows and the app. Every plan keeps Decision 65: inside a window only registered `--m-*` properties (and clip-path) animate.

| # | Plan | Severity | Status |
|---|---|---|---|
| 001 | Opening a card: 280 ms, content by ~350 ms, close in 200 ms | HIGH | done |
| 002 | Switching sections: charts draw in the first frame; shorter word settle | HIGH | done |
| 003 | The tab pill moves in the click's own frame | HIGH | done |
| 004 | Settings close with a 150 ms exit | MEDIUM | done |
| 005 | No ease-in, no transition: all | MEDIUM | done |

**Order:** 002, 003, 001, 004, 005 (independent; 002 and 003 touch `sectionMotion.ts`/`window-frame.css` together with 004).

Not planned yet: 006 one set of easing tokens in `tokens.css`; 007 popover entrance from its trigger.
