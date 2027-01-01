[![make.fun — Make the best curling game](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![Rank — aehyok/makefun-curling-game](https://make.fun/badge/best-curling-game-20261228-2125/aehyok/makefun-curling-game/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)
[![Reward — aehyok/makefun-curling-game](https://make.fun/badge/best-curling-game-20261228-2125/aehyok/makefun-curling-game/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)

# Emberfrost Curling Club

A little fire. A little frost. A very good line.

An original desktop browser curling game on a lantern-lit alpine night sheet. Lead the vermilion-handled **Ember Foxes** against the cobalt-and-teal **Frost Herons**, or share the sheet in local two-player play. Pebbled ice, pine boards, brass scoring, speckled granite, rotating handles, brush trails, brooms and snow-like ice shavings are all drawn procedurally on Canvas. Read the resting forecasts, ask the skip for a legal shot, brush the line, then replay what actually happened.

There are no external game assets, libraries, fonts, runtime network services or build tools. The README badges above are remote documentation images; they are not part of the game.

## Run locally

Use Node.js 24 with its built-in TypeScript support:

```sh
node serve.ts
```

Open `http://localhost:8080`. To choose a port:

```sh
node serve.ts --port 8081
```

No `npm install` or build step is needed. Any static HTTP server can serve `game/`. Use HTTP rather than double-clicking `index.html`, because browsers restrict ES module loading from `file:` URLs. Once the local files are served, the game does not contact any external host.

The design space is 1280 × 720 and scales uniformly with letterboxing. The main view magnifies the far house and guard zone without stretching circles; a full-sheet strip follows the delivery from the hack. The button close-up shows scoring circles and distances in meters. Forecast cards deterministically choose empty ice rather than hiding stones, the brush trail, brooms or house. A backed diameter key replaces tiny labels on the rings.

## Modes and match setup

- **Solo:** play the Ember Foxes against the club skip, who considers draws, guards, freezes, hit-and-stick shots, peels, raises and aligned double takeouts. Search is spread across animation frames. The AI also brushes for carry and line.
- Choose **Apprentice / Club / Veteran**. Club is the default. Apprentice has larger execution errors and intermittent brushing; Veteran has very small errors and refines its three best legal candidates. All levels adjudicate five-rock protection, and execution errors fall back to the selected legal shot if they would cause a protected-guard removal. AI brushing does not alter a protected-guard shot into a different collision.
- **Two-player hot-seat:** alternate teams on one keyboard and mouse. The active team and stone number are shown in the delivery panel.
- Choose **4, 6 or 8 ends** and which team has the **first hammer**. Defaults are six ends and Foxes hammer, with Herons delivering first. Solo difficulty is disabled in hot-seat mode. Rematches retain these settings. Tied matches continue into extra ends until an end produces a leader.
- The end summary explains the score, steal or blank and the resulting hammer transfer. Inspect distances or replay the last shot before continuing. Crowded distance lists scroll inside the summary instead of overflowing. Final results offer a rematch. Pause and rules are available from the toolbar.

### Four Alpine Ice Sheets and four Rival Skips

The setup picker changes real physics, previews, AI simulations and live telemetry together:

| Ice sheet | Drag / curl / brush carry | Character |
| --- | --- | --- |
| Sheet 01 · Alpine Night (default) | 1.00 / 1.00 / 1.00 | Original balanced physics, unchanged |
| Sheet 02 · Keen Championship | 0.92 / 1.14 / 1.08 | Faster slate-blue ice, responsive sweeping |
| Sheet 03 · Frosted Pond | 1.09 / 0.86 / 1.18 | Heavy pale frost, tighter curl, bigger brush reward |
| Sheet 04 · Bonspiel Swing | 0.98 / 1.26 / 1.06 | Warm lantern tint and pronounced low-speed swing |

Weight remains calibrated to Alpine: read the new sheet's carry and bend rather than assuming the same release reaches the same spot. The active sheet is engraved on the board. Solo rivals retain the separate Apprentice / Club / Veteran difficulty settings: **Maren Solberg · Club Skip** preserves balanced Club tactics; **Sora Takahashi · Guard Architect** values guards, freezes and protected steals; **Torsten Lind · Heavy Peeler** rewards actual removals; **Callum Reid · Bonspiel Veteran** protects hammer, executes more precise draws and refines extra candidates. Hot-seat disables the rival controls; rematches retain the selections.

## Broadcast Shot-Grading & Match Analytics

Every adjudicated delivery earns a 0 / 25 / 50 / 75 / 100 percent shot grade, using the World Curling scoring scale with automatic draw, guard and takeout criteria. FGZ fouls and hogged stones earn zero; hit-and-stick, useful removals and scoring improvements reward a plan. The last-delivery card carries a compact percentage badge. End and Match Complete overlays compare Foxes / Herons Shooting %, Draws %, Takeouts %, hammer conversions and steals across the match. Analytics never change physics or scoring.

The Skip's Broom Ice Target marks your aimed line directly on the ice, tilted with CW / CCW turn. Ask Skip highlights it with a warm gold halo and a SKIP'S BROOM tag; adjusting the line clears that advice highlight.

## 3-Match Alpine Bonspiel Cup

Choose Alpine Bonspiel Cup below Club drills: beat Maren Solberg on Alpine (4 ends, Club), Sora Takahashi on Keen (4 ends, Club), then Callum Reid on Bonspiel Swing (6 ends, Veteran). Round badges follow play and summaries; wins unlock the next round, losses offer Retry Round, and the final win crowns the Bonspiel Champion. Ties use normal extra ends. Progress saves locally when a match ends, survives reloads, and remains playable if storage is corrupt or blocked. Cup matches always use solo play and Foxes first hammer, without changing your normal setup or drill stars. Champion status stays on setup until you choose to play the Cup again.

The pure `match-stats.js` and `bonspiel.js` modules own grading / averages and validated Cup progression / persistence respectively. `window.__emberfrost.snapshot()` includes detached team-stat summaries and Cup progress for offline verification.

## Tactical Club drills

Choose **Club drills** on the setup screen for eight single-player, one-stone challenges in a compact two-column picker. Lessons always use baseline Alpine ice so their proven lines remain reproducible:

1. **Draw to the button:** find the pocket between both teams' counters and rest your delivery within 0.60 m of center.
2. **Brush for carry:** carry genuinely short weight into the house with at least 0.5 seconds of brushing; your delivered stone must count. Simply increasing weight cannot bypass the brushing lesson: the same unbrushed shot must stop before the house.
3. **Take the shot stone:** remove the central Heron #8 from play and leave the Foxes lying shot. Merely displacing that designated stone does not pass.
4. **Two to win:** trailing 3–4 on the final hammer delivery, curl around a center guard, add a second counter and score at least two to win. The direct button draw is blocked.
5. **Freeze to the shot stone:** nestle within 0.34 m of the Heron backing stone, move it no more than 0.12 m, and finish closer to center.
6. **Double takeout:** clear both aligned Heron counters entirely out of play with one shoulder hit.
7. **Hit and roll behind cover:** remove the exposed Heron and leave your shooter lying shot within 0.25 m of your untouched front guard's line.
8. **Raise the guard:** tap your original front Foxes guard into shot position within 0.50 m of the button.

Each lesson uses the normal delivery, 90 Hz live integrator, adjudication, scoring, telemetry and shot replay. There is no opponent follow-up: the result appears immediately after your stone settles. **Retry** (also in Pause) restores the exact board and starting aim; **Next drill**, **Drill picker** and **Back to setup** stay available on the result. Replay temporarily hides the result and returns to it unchanged when closed.

Success earns 1–3 stars: three for a counter within 0.30 m, two within 0.90 m, otherwise one for meeting the goal. Raises measure the raised guard, not the shooter; doubles earn three for clearing both and retaining the shooter, two if it also leaves play. Failure always earns zero. **Ask skip / T** runs the existing cooperative search, verifies its suggestion against the drill's actual goal at 90 Hz, and substitutes a proven fallback when needed. It never auto-delivers and caps that attempt at two stars. In the carry lesson, hold Space when **BRUSH NOW** appears at the 30 m approach to the far hog until rest; brushing from the hack can overshoot. Best stars for all eight are saved locally; old four-drill saves migrate without losing progress, and corrupt/unavailable storage is safe. Retry, replay and Home preserve normal solo/local selections.

## Controls

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Aim | Click the main sheet; this never delivers | A / D or left / right arrows fine-tune across the sheet |
| Draw or guard weight | Clicking also sets weight for the clicked distance; wheel or slider adjusts it | W / S or up / down arrows |
| Presets | Guard / Draw / Hit buttons | 1 guard, 2 draw, 3 takeout |
| Spin | Rotation button or right-click the sheet | Q out-turn, E in-turn, R toggle |
| Deliver | Deliver stone button | Enter |
| Ask skip | Ask skip button; press again to cancel | T |
| Sweep while rolling | Hold the ice or the **Hold to Sweep** button | Hold Space, including after clicking a control |
| Last-shot replay | Replay toolbar button, or Replay last shot in the end summary | B |
| Close replay | Close button | Escape, Enter, B or P; closing never delivers or advances the end |
| Measurements | Measure button | V |
| Pause / resume | Pause button | P or Escape |
| Rules / close rules | Rules button / Back to the ice | H; Enter also closes the handbook |
| Mute | Sound button | M |
| Delivery playback | Pace button cycles normal / 1.6× / 2.4× | — |

Selecting **Hit** keeps takeout weight when clicking a new target. Selecting Guard or Draw restores click-to-weight aiming. The slider measures the nominal distance an unbrushed shot would travel, not an arbitrary power percentage.

Fine aiming and weight adjustments unlock sound without playing a UI click for every increment.

## Tactical reading, telemetry and replay

- **Before release:** blue dashes/rings show no brushing; teal shows brushing continuously from 30 meters. The **Shot outlook** comparison reuses these simulations, applies the real adjudication rules, and reports score, removals, draw/guard/hit classification and FGZ/hog/out warnings. Team-colored arrows show displaced stones. Protected opponent guards are individually marked; the badge counts how many of the first five throws remain. A short strategy line identifies hammer and the plan for two, a blank, a steal, a lead or the final/extra end.
- **Ask skip:** runs the legal search cooperatively and sets aim, weight and turn without delivering. Manual aim, weight or spin adjustments cancel a pending request, as does a turn change. You remain responsible for pressing Deliver or Enter.
- **While rolling:** blue projects rest if brushing stops now; teal projects another **1.5 seconds of brushing**, then rest. Both use the shared live integrator and are throttled/cached rather than recomputed at every physics substep. Gold accents identify projected scoring deliveries. Live overlays are absent on the setup screen.
- **Delivery telemetry:** actual speed in m/s, release weight, spin/curl direction, release-to-far-hog split, brushing time and projected adjudicated score. Carry is the signed along-sheet difference between the original unbrushed resting position and the present no-more-brushing forecast. No brushing means exactly zero carry; an adjudicated removal makes positional carry unavailable. Collisions can change the result or make the difference negative. The overview strip follows speed and distance from the hack.
- **After rest:** the previous delivery's hits, brushing and score remain in a separate compact line, with the full outcome available on hover. This never replaces current tactical instructions, skip calls or rule warnings.
- **Replay:** a bounded recording of the latest actual delivery, with brushing, impacts and its final adjudicated board. Replay is render-only: it never simulates a new outcome or changes stones, score, turn, hammer, end or aim. AI and live simulation freeze during replay, including on solo AI turns. Replay is silent to avoid duplicating live cues; it is unavailable while rolling or before a recording exists. New matches, fresh ends and Home clear the recording.

A normal delivery compresses the physical flight into a few seconds; changing playback pace does not change physics. Leaving the window or hiding the tab pauses an active turn.

## Procedural rink sound

All foley is synthesized locally with Web Audio: speed-filtered granite rumble and fine pebble crackle, alternating textured broom strokes, a soft handle/release transient, low collision knocks with short inharmonic granite ringing, and gentle hog/foul/out cues. End, steal, blank and victory effects are distinct. Sliding follows the fastest active moving stone, including a struck stone after the shooter stops; optional stereo panning follows sheet position with a mono fallback.

Every voice routes through one master gain and compressor. Only a user gesture creates/resumes the AudioContext. Mute immediately silences loops and cancels scheduled one-shots, including delayed effects; the preference is safely retained in localStorage when available. Continuous loops allocate no nodes per frame, one-shots are capped and disconnected on completion, and unavailable audio/storage never prevents play. There is no soundtrack or downloaded audio.

## Rules implemented

1. **Eight stones per team per end**, delivered alternately. The hammer is the last-stone advantage and remains explicitly visible on the board.
2. **Five-rock Free Guard Zone:** during the first five deliveries, an opponent's guard between the far hog and tee lines, outside the house, cannot be removed. The protected zone is hatched, protected opponent guards are highlighted, and remaining protected throws are counted. A violation removes the delivered stone and restores every earlier stone to its pre-delivery position.
3. **Hogged stones:** an untouched delivery must fully cross the far hog line. A stone that makes contact with another stone is exempt.
4. **Out of play:** touching a side board, or passing completely beyond the back line, removes a stone. The back-line test uses the trailing edge of the stone.
5. **Biting counts:** a stone whose edge touches the 12-foot house is in the house.
6. **Scoring:** only the closest team scores, one point for every stone closer to the button than the opponent's nearest. Gold outlines and measurements identify scoring stones. Indistinguishable closest distances do not earn an arbitrary point.
7. **Hammer:** a blank end retains it; a scoring team loses it. Scoring without hammer is a steal.
8. **Extra ends:** regulation ties continue until an end breaks the tie.

The simulation uses meters, fixed substeps, deterministic pebble variation, nearly constant sliding friction, increasing low-speed curl, equal-mass impacts, positional separation and finite stopping speeds. Brushing reduces friction and curl rather than adding an artificial forward impulse.

## Source architecture

Everything shipped to the browser is under `game/`:

| Module | Responsibility |
| --- | --- |
| `config.js`, `random.js` | Meter-based geometry, tuning, team colors, view transform and seeded randomness |
| `ice-physics.js` | Shared integration, stopping, boundary removal and simulation helpers |
| `ice-sheets.js` | Four immutable ice profiles, exact Alpine baseline and safe default lookup |
| `rival-skips.js` | Four immutable named tactical profiles, refinement and precision tuning |
| `collisions.js` | Equal-mass momentum transfer and overlap separation |
| `curling-rules.js` | House / guard classification, scoring, delivery adjudication and hammer changes |
| `delivery.js` | Curl-compensated launches and unswept / swept trajectory simulation |
| `shot-telemetry.js` | Cached live counterfactuals, honest brushing carry, speed / hog split and last-delivery reports |
| `tactical-forecast.js` | Adjudicated preview comparison, projected scoring, hammer strategy and cancellable cooperative skip advice |
| `forecast-overlay.js` | Deterministic obstacle-aware card / diameter-key placement and readable two-option forecast legend |
| `shot-replay.js` | Bounded actual-motion recording, brushing / impacts, adjudicated final state and non-destructive playback |
| `match.js` | Alternating deliveries, end history, totals, regulation and extra-end state machine |
| `tactical-drills.js` | Independent one-shot lesson fixtures, verified skip lines, adjudicated grading and validated best-star storage |
| `skip-ai.js` | Legal candidate search, doubles, difficulty errors, Veteran refinement and AI brushing |
| `input.js` | Pointer aiming, click-to-weight, keyboard input and hold-to-sweep input |
| `audio.js` | Gesture-unlocked layered foley, panning, bounded voices, master compression and persisted mute |
| `delivery-sounds.js` | Live release / hog / foul / out / result events and fastest-stone slide selection |
| `drawing.js` | Canvas primitives and meter / screen transforms |
| `rink-renderer.js` | Cached alpine rink, circular houses, guard highlighting, previews and overview strip |
| `stone-renderer.js` | Granite texture, shadows, colored rotating handles and stone numbers |
| `sweep-effects.js` | Bounded brush history, luminous polished trail, two brooms and shavings |
| `hud.js` | Brass score board, end / hammer / stones-left labels and measured button close-up |
| `menus.js` | Accessible native controls, setup, handbook, pause and end / match summaries |
| `renderer.js` | Uniform desktop scaling and Canvas composition |
| `shots.js` | Deterministic editorial fixtures using the real renderer and integrated sweep histories |
| `main.js` | Fixed-clock loop, responsive AI orchestration and input / UI / audio wiring |

`game/index.html` contains the native controls, an inline data favicon and local module entry. `game/style.css` lays out the controls and left-side menus without covering the house. Physics, rules, delivery, match and AI modules can be imported directly from Node for tests.

## Deterministic capture states

`shots.json` defines the four captures, cover first:

| Filename | Query | State |
| --- | --- | --- |
| `1-play.jpg` | `?shot=play&seed=1` | End-three live delivery, honest telemetry, stop/continue forecast comparison, vivid brushing and both teams |
| `2-house.jpg` | `?shot=house&seed=1` | Fourteen-stone late end, unobstructed guard, adjudicated takeout comparison and current tactical instructions |
| `3-start.jpg` | `?shot=start&seed=1` | Opponent / difficulty / length / first-hammer setup, both teams and brush history; no live forecast overlay |
| `4-end.jpg` | `?shot=end&seed=1` | Sixteen-stone summary, two-point steal, distances and explicit hammer-transfer explanation |

For example, load `http://localhost:8080/?shot=play&seed=1`. Each scene is frozen after rendering, sets `window.__shotReady = true`, and sets `data-shot-ready="true"` on the root HTML element. The real renderer, real stone geometry and real integrated brush history are used; the fixtures do not load image stand-ins. The `seed` controls procedural texture and handle angles. Without `shot`, the game is interactive.

Real browser captures are intentionally left to the capture process. Do not substitute the old starter images or fabricated screenshots. Place only the four resulting JPEG or PNG captures in `screenshots/`, with the names above if using JPEG. Each must fit the packager's 256 KiB image cap.

## Local dossier packaging

```sh
MAKEFUN_OUTPUT_DIR=./out node main.ts
```

The packager copies `game/` and `screenshots/`, then creates `out/dossier.json` with `vendor/makefun-game.ts`. It validates the game entry before copying and retains the starter's dossier caps. Packaging is local only: it does not commit, push, upload or submit an entry. Until real screenshots are present, a clear missing-screenshots dossier refusal is expected.

Syntax can be checked without a browser:

```sh
for file in game/src/*.js; do node --check "$file" || exit 1; done
node --check main.ts
```

Run the browser-free regression suite:

```sh
node --test tests/*.mjs
node scripts/verify-drill-solutions.mjs
git diff --check
```

The suite covers curl and sweeping, impact transfer, boundaries, FGZ restoration, scoring/hammer, cooperative AI, difficulty and safe execution errors, telemetry and forecast cache accuracy, advice cancellation, read-only replay, feedback priority, free-area annotation placement, result explanations, keyboard semantics and audio event wiring. A mock AudioContext verifies synthesis layers, speed/filter/pan response, master/compressor routing, immediate mute of scheduled voices, storage failures, lazy unlock, bounded allocations and cleanup. Chrome is not required for these module and DOM/Canvas tests; pixel-level capture and final layout checks still require a browser. The existing three remote badges remain documentation-only.

## License

MIT. See [LICENSE](LICENSE). Original game implementation and procedural artwork; the vendored packaging library retains its existing license information.
