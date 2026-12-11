# Live heart rate over Bluetooth from the Fitbit Air

*Research for health-biometrics F63-F69 and the Decision 73 amendment "live heart rate over Bluetooth" (2026-12-12). Question from the owner: while a study session runs, can KRNL0 read the Fitbit Air's heart rate every second, straight from the Windows laptop, without the phone or Google's cloud? What does it cost?*

## Answer in short

Yes, and it costs nothing to buy or install. The Fitbit Air shares heart rate over the standard Bluetooth Heart Rate profile once **Share heart rate** is on in the Google Health app. Electron 30's built-in Web Bluetooth reads it on Windows: a test on the owner's laptop (Barrot Bluetooth 5.4 adapter, Windows 11) found the owner's **"Google Fitbit Air"** nearby and showed that a connect started by KRNL0 itself works without a click. No native module, no rebuild, no extra hardware. KRNL0 holds the watch only while a session runs, to spare the watch's battery.

## 1. What the watch sends

| Fact | Source | How sure |
|---|---|---|
| Open Google Health, tap **Connections**, your device, then **Share heart rate**, then bring the band near the equipment. | Google Health Help, "Share your real-time heart rate with fitness equipment & apps" [1] | Google's own page |
| "Sharing real-time heart rate to fitness equipment impacts battery life of your device." | [1], footnote | Google's own page |
| Charge 6 connects to one piece of equipment or app at a time; Pixel Watch 3 or later to two at most. The Air's limit is not given. | [1] | Google's own page (not for the Air) |
| The Air shares the standard Heart Rate Service `0x180D` (Heart Rate Measurement `0x2A37`), the one gym equipment and Zwift use, about once a second, and only while sharing is on ("won't advertise 0x180D 24/7"). Battery level is the Battery Service `0x180F`. | AyushSagar16/fitbit-air README and docs/RESEARCH.md [3] | Third party, consistent with [1] |
| "Google's implementation may require bonding (pairing)"; on Windows "pair via Settings → Bluetooth & devices once" if subscribing fails. | [3] docs/RESEARCH.md | Third party, hedged by its author |
| **Always visible** (under Share heart rate) keeps the band findable at all times, so an app finds it at the start of each workout without opening the phone screen; it uses more battery. | FITIV [2], Pulsoid [4] | Third party (not on Google's page) |
| Without Always visible the Share heart rate screen must be open on the phone each time. | Pulsoid [4] | Third party |
| A "connected" status alone does not prove data flows; check that Google Health shows the band as sharing. | HypeRate help forum [5] | User report |

**What we found ourselves (2026-12-11, owner's laptop):** a scan in Electron 30 listed `66:49:0D:2E:8E:81 "Google Fitbit Air"`. The first byte `0x66` (top bits `01`) marks a *resolvable private address*, which rotates. So KRNL0 remembers the watch by its advertised **name** as well as its id. A scan filtered to the Heart Rate service found nothing at that moment: Share heart rate was off, which matches [3].

**Not known (not tested on the real watch):** whether the phone's own link and a laptop can both hold the Air while it shares (Charge 6 allows one sharing client [1]; the phone's sync link is a different, encrypted service [3]); how much battery an hour of sharing costs; whether the Air asks to pair on Windows.

## 2. How KRNL0 can read it on Windows

| | Web Bluetooth in the window (chosen) | Native module (`@abandonware/noble`, `@stoprocent/noble`) |
|---|---|---|
| Install | Nothing: Chromium in Electron 30 has it | A native addon, rebuilt per Electron version; the stock noble on Windows needs the WinUSB driver swapped in with Zadig (the adapter is then lost to Windows), the WinRT fork needs its own build |
| Pairing | Windows pairing through `session.setBluetoothPairingHandler` ("just works" confirmed for the watch KRNL0 connects to; a PIN is never guessed) [6] | OS pairing, by hand |
| Picking the watch | `select-bluetooth-device` gives the list to the main process; KRNL0 shows it as its own app-styled list (no system chooser) [6][7] | Own scan |
| Connect without a click | `requestDevice` refuses without a user gesture ("Must be handling a user gesture"), but `webContents.executeJavaScript(code, true)` gives one: **tested, works**. A held device reconnects with `gatt.connect()` with no chooser. `navigator.bluetooth.getDevices` is **not** in Electron 30 (tested). | Free |
| Where it runs | The page (renderer); the main process steers it | Main process |
| Platforms | Windows 10+, macOS, ChromeOS; Linux behind a flag | Varies |

**Choice: Web Bluetooth.** It needs nothing installed, the tests on the owner's machine passed, and the release pipeline stays as it is. The cost is one indirection: the radio lives in the page, so the main process (which owns state, the CLI and storage) steers it with `executeJavaScript(…, true)` and the page reports readings back over IPC. If Windows ever refuses the gesture trick, the fallback is the WinRT noble fork in the main process behind the same `Radio` interface (`src/main/health/liveHr.ts`).

## 3. When to connect (battery)

Sharing costs the watch battery [1][3], and holding a link adds radio time on both ends. So KRNL0 connects only while a session runs (the timer's `running` state), lets go on pause, a break or stop, and connects again on the next start. The watch keeps advertising while Always visible is on, which KRNL0 cannot change; the setup says so and the owner can turn sharing off on the phone after studying.

Reconnects are quiet: 3, 5, 10, 20, then every 30 s while the session runs; a link silent for 15 s counts as dropped; a connect that has not come up in 30 s is retried. Meanwhile the window shows Google's reading with its age, with no message (owner rule: no technical notices).

## 4. Data

Per-second readings stay in memory for the session (at most 4 hours). Each finished minute with at least 10 readings is stored as one value in `health/minutes/` and marked `ble`, only where Google has no minute yet; Google's own minute replaces it when the phone syncs. The routine sync's "last stored minute" ignores `ble` minutes, so Google's late upload is still fetched. No new store.

## Sources

1. Google Health Help, "Share your real-time heart rate with fitness equipment & apps": https://support.google.com/googlehealth/answer/14236705?hl=en
2. FITIV, "How to See Live Heart Rate on Fitbit Air": https://www.fitiv.com/blog/fitbit-air-live-heart-rate
3. AyushSagar16/fitbit-air (unofficial reader), README and docs/RESEARCH.md: https://github.com/AyushSagar16/fitbit-air
4. Pulsoid, "How to show heart rate on stream using Fitbit Air": https://blog.pulsoid.net/post/how-to-show-heart-rate-on-stream-using-fitbit-air
5. HypeRate help, "fitbit air issue?": https://help.hyperate.io/support/android-app/fitbit-air-issue-8556
6. Electron, Device Access (Web Bluetooth, `select-bluetooth-device`, `setBluetoothPairingHandler`): https://www.electronjs.org/docs/latest/tutorial/devices
7. Electron, webContents `select-bluetooth-device` event: https://www.electronjs.org/docs/latest/api/web-contents
8. Chrome for Developers, "Communicating with Bluetooth devices over JavaScript" (Web Bluetooth on Windows 10+): https://developer.chrome.com/docs/capabilities/bluetooth
9. Bluetooth SIG, Heart Rate Service 1.0 (Heart Rate Measurement format: flags, uint8/uint16 rate, energy expended, RR intervals in 1/1024 s).
