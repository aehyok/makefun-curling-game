[![make.fun — Make the best curling game](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![Rank — aehyok/makefun-curling-game](https://make.fun/badge/best-curling-game-20261228-2125/aehyok/makefun-curling-game/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)
[![Reward — aehyok/makefun-curling-game](https://make.fun/badge/best-curling-game-20261228-2125/aehyok/makefun-curling-game/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)

# Emberfrost Curling Club

A little fire. A little frost. A very good line.

An original desktop browser curling game on a lantern-lit alpine night sheet. Lead the vermilion-handled **Ember Foxes** against the cobalt-and-teal **Frost Herons**, or share the sheet in local two-player play. Pebbled ice, pine boards, brass scoring, speckled granite, rotating handles, brush trails, brooms and snow-like ice shavings are all drawn procedurally on Canvas. Ice slide, granite impacts, brushing and end chimes are synthesized with Web Audio.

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

The design space is 1280 × 720 and scales uniformly with letterboxing. The main view magnifies the far house and guard zone without stretching circles; a full-sheet strip follows the delivery from the hack. The button close-up shows scoring circles and distances in meters. Sound starts only after a user gesture and can be muted.

## Modes and match setup

- **Solo:** play the Ember Foxes against the club skip, who simulates draws, guards, takeouts and freezes before calling a shot. Search is spread across animation frames. The AI also brushes when a shot needs more carry.
- **Two-player hot-seat:** alternate teams on one keyboard and mouse. The active team and stone number are shown in the delivery panel.
- Choose **4, 6 or 8 ends**. Foxes have the first hammer; Herons deliver first. Tied matches continue into extra ends until an end produces a leader.
- Use the end summary to inspect distances and hammer ownership before starting the next end. Final results offer a rematch. Pause and rules are available from the toolbar.

## Controls

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Aim | Click the main sheet; this never delivers | A / D or left / right arrows fine-tune across the sheet |
| Draw or guard weight | Clicking also sets weight for the clicked distance; wheel or slider adjusts it | W / S or up / down arrows |
| Presets | Guard / Draw / Hit buttons | 1 guard, 2 draw, 3 takeout |
| Spin | Rotation button or right-click the sheet | Q out-turn, E in-turn, R toggle |
| Deliver | Deliver stone button | Enter |
| Sweep while rolling | Hold the ice or the **Hold to Sweep** button | Hold Space, including after clicking a control |
| Measurements | Measure button | V |
| Pause / resume | Pause button | P or Escape |
| Rules / close rules | Rules button / Back to the ice | H; Enter also closes the handbook |
| Mute | Sound button | M |
| Delivery playback | Pace button cycles normal / 1.6× / 2.4× | — |

Selecting **Hit** keeps takeout weight when clicking a new target. Selecting Guard or Draw restores click-to-weight aiming. The slider measures the nominal distance an unbrushed shot would travel, not an arbitrary power percentage.

The dashed forecast uses the same collision-aware physics as live play. The faint teal alternative shows continuous brushing starting at 30 meters, so it illustrates extra carry and a straighter line. Actual results depend on when you brush. A normal delivery compresses the physical flight into roughly a few seconds; changing playback pace does not change physics. Leaving the window or hiding the tab pauses an active turn.

## Rules implemented

1. **Eight stones per team per end**, delivered alternately. The hammer is the last-stone advantage and remains explicitly visible on the board.
2. **Five-rock Free Guard Zone:** during the first five deliveries, an opponent's guard between the far hog and tee lines, outside the house, cannot be removed. The protected zone is hatched and labeled. A violation removes the delivered stone and restores every earlier stone to its pre-delivery position.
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
| `collisions.js` | Equal-mass momentum transfer and overlap separation |
| `curling-rules.js` | House / guard classification, scoring, delivery adjudication and hammer changes |
| `delivery.js` | Curl-compensated launches and unswept / swept trajectory simulation |
| `match.js` | Alternating deliveries, end history, totals, regulation and extra-end state machine |
| `skip-ai.js` | Candidate generation, cooperative simulation search, evaluation and AI brushing |
| `input.js` | Pointer aiming, click-to-weight, keyboard input and hold-to-sweep input |
| `audio.js` | Gesture-unlocked procedural rink foley and mute state |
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
| `1-play.jpg` | `?shot=play&seed=1` | End-three delivery mid-brush, long vivid trail, brooms, shavings and both teams' stones |
| `2-house.jpg` | `?shot=house&seed=1` | Fourteen-stone late-end position, measured scoring rings and a decisive takeout forecast |
| `3-start.jpg` | `?shot=start&seed=1` | Opening-end exhibition behind mode / end-count setup, with both teams and a brush trail |
| `4-end.jpg` | `?shot=end&seed=1` | Sixteen-stone end summary, a two-point steal, stone distances, current and next hammer |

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

The development verification covers curl signs, sweeping carry and straightening, impact transfer and tunneling, hog / back / board removal, five-rock restoration, house biting, scoring and hammer changes, complete AI matches, staged stone separation, and keyboard / pointer interactions. Chrome is not required for these module and DOM/Canvas-harness tests; pixel-level capture and layout confirmation still require a working browser.

## License

MIT. See [LICENSE](LICENSE). Original game implementation and procedural artwork; the vendored packaging library retains its existing license information.
