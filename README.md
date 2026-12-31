# DRIFTHOME

A cozy 3D space-exploration game by Matthew "Frog" Finley. Bolt wakes in the cabin of a drifting ship, floats in zero-g, takes the helm, and flies out through a nebula and an asteroid field toward the planet Ember and its sky dock.

Plain JavaScript and [three.js](https://threejs.org/) 0.186.1, vendored in `vendor/` (no build step, no CDN). The simulation in `game.mjs` is deterministic and separate from rendering, so a run can be replayed and checked headlessly. The scripted flight is unchanged: seeds 1–8 still match the committed event logs.

## Play

**[Play DRIFTHOME](https://m-fin.github.io/drifthome/)** in the browser.

Keyboard, mouse, Xbox-style gamepad, or touch.

| | |
|---|---|
| WASD | Walk, float, or (at the helm) thrust and strafe |
| Mouse / arrows | Look. Arrows also turn. Click the view to capture the mouse |
| Space / C | Up / down. Shift is down on foot, and boost at the helm |
| F | Float or walk |
| E | Take the helm in the cockpit, unbuckle, or hold to grab a yellow handhold |
| P | Self-Driving tour of the cabin. Move to take over |
| O | Photo mode |
| G / Esc / gear | Settings |
| H | Show or hide the controls |
| U | Show or hide the HUD |

On a phone or tablet, a stick sits on the left and Helm, Grab, Float, Up, Down, and Boost sit on the right. Drag the right side of the screen to look.

Fly with W. The nose follows the mouse or the right stick. Land slowly on Ember's pad, or creep into the sky dock nose-first. The cabin windows show Ember and the stars turning with the ship. Unbuckle during a coast and watch it from inside.

From a local server (ES modules will not load from `file://`):

```sh
python3 -m http.server 8765
# http://127.0.0.1:8765/
```

The same page is at <https://m-fin.github.io/drifthome/>. `.github/workflows/pages.yml` publishes it on each push to `main`.

Useful query flags: `?seed=1`, `&m1=1` for the cabin-only sandbox, `&demo=1` to watch the scripted flight, `&hud=0` to hide the HUD.

## Settings

G, Esc, or the gear opens Settings. Esc closes it (while photo mode is open, Esc still leaves photo mode). H, or the ? button beside the gear, shows the controls. Esc closes that list. It stays closed during `?demo=1` and headless replays, and while it is hidden it does not take clicks or keys.

Look sensitivity scales the mouse, the right stick, and a touch drag from 0.25× to 3×. Arrow keys stay at the same speed. Invert Y flips look up and down. Gamepad stick deadzone defaults to 0.15, the same threshold the sticks already used. A light trigger still takes over from Self-Driving at that 0.15.

Field of view is the vertical angle of the player cameras, from 58° to 100°. The default is 58°, which is the landscape cabin camera, so a player who never touches it sees the same picture as before. At 58° the game keeps today's cameras: the cabin camera is 58° in landscape and 62° in portrait, and the chase camera is 55° in landscape and 68° in portrait. Any other value is applied live to both cameras and stays put when the window is resized. Photo mode still starts from the cabin camera's current field of view, then the scroll wheel changes only the photo camera (12° to 100°) and does not write the setting.

Render resolution is how large a picture the view draws, from 50% to 100% in steps of 10. 100% is the default and keeps today's pixel ratio: the device pixel ratio, capped at 1.35 on a phone or tablet and 1.6 on a larger screen, then held to a 1280×720 or 1600×900 pixel budget, and never under 0.75. A lower percent multiplies that ratio and applies immediately, including when the window is resized. Photo mode still saves at the chosen frame size. `?demo=1` and headless replays ignore the saved value and stay at 100%.

Show HUD is on by default. Unchecking it hides the seed, time, and flight readout in the corner. U toggles the same setting during live play and saves it. `?hud=0` still hides the HUD, and while that flag is in the URL the checkbox stays off and disabled. Photo mode still hides the HUD.

Sound effects is on by default. Unchecking it mutes the Self-Driving chime that plays when you take over. The engine hum is unchanged.

The browser stores them under the `localStorage` key `drifthome.settings.v1`. A missing, broken, or out-of-range value falls back to the default, and if storage is blocked the game still runs. `?demo=1` and headless replays ignore saved settings, so the scripted flight does not change.

## Tests

Node 20. Nothing to install; three.js is vendored.

```sh
npm test
```

That runs the collision playtest, the golden event logs for seeds 1–8 (M1 and M2), the helm checks, and the settings checks. Browser checks in `tests/` need headless Chrome.

## Layout

[TECHNICAL.md](TECHNICAL.md) is the file-by-file map. `PLAN.md` and `STORY.md` are the design notes. Rendered stills and capture bundles stay out of git.

## License

[MIT](LICENSE). Copyright (c) 2026 Matthew Finley.
