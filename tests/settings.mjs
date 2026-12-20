// Player settings: parse, look scale, stick deadzone, field of view, render resolution, HUD, and sound. The sim does not import this.
// node tests/settings.mjs
import { readFileSync } from 'node:fs';
import {
  DEFAULT_SETTINGS, LOOK, STORAGE_KEY, SETTINGS_VERSION, TRIGGER_HANDOFF,
  FOV_MIN, FOV_MAX, BASE_FOV,
  RENDER_SCALE_MIN, RENDER_SCALE_MAX, RENDER_SCALE_STEP,
  defaultSettings, parseSettings, loadSettings, saveSettings, lookScale,
  builtinFov, activeFov, playFovOverride, renderPixelRatio,
  effectiveShowHud, shouldPlaySound,
  pointerLook, footStickLook, helmStickLook, axisDeadzone, radialStick,
} from '../settings.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('PASS', m); else { fail++; console.log('FAIL', m); } };
const near = (a, b, e = 1e-12) => Math.abs(a - b) <= e;

ok(STORAGE_KEY === 'drifthome.settings.v1' && SETTINGS_VERSION === 1, 'namespaced versioned storage key');
ok(DEFAULT_SETTINGS.lookSensitivity === 1 && DEFAULT_SETTINGS.invertY === false && DEFAULT_SETTINGS.stickDeadzone === 0.15, 'defaults match today (1x, no invert, DZ 0.15)');
ok(FOV_MIN === 58 && FOV_MAX === 100 && DEFAULT_SETTINGS.fov === 58, 'fov default is 58, the landscape cabin camera, and the slider spans 58–100');
ok(BASE_FOV.cabin.landscape === 58 && BASE_FOV.cabin.portrait === 62, 'cabin cameras stay 58 landscape / 62 portrait');
ok(BASE_FOV.chase.landscape === 55 && BASE_FOV.chase.portrait === 68, 'chase cameras stay 55 landscape / 68 portrait');
ok(TRIGGER_HANDOFF === 0.15, 'trigger hand-off stays at the old deadzone');
ok(LOOK.mouse.yaw === 0.004 && LOOK.mouse.pitch === 0.003, 'mouse look gains');
ok(LOOK.touch.yaw === 0.005 && LOOK.touch.pitch === 0.0035, 'touch-drag look gains');
ok(LOOK.stickFoot.yaw === 2 && LOOK.stickFoot.pitch === 1.5, 'on-foot right stick gains');
ok(LOOK.stickHelm.yaw === 1.7 && LOOK.stickHelm.pitch === 1.25, 'helm right stick gains');

const fresh = defaultSettings();
fresh.lookSensitivity = 9;
ok(defaultSettings().lookSensitivity === 1 && defaultSettings().fov === 58 && DEFAULT_SETTINGS.lookSensitivity === 1, 'defaultSettings() is a copy');
ok(DEFAULT_SETTINGS.showHud === true && DEFAULT_SETTINGS.sound === true, 'HUD and sound default to on');
ok(defaultSettings().showHud === true && defaultSettings().sound === true, 'defaultSettings() copies HUD and sound');

// --- parse: invalid / missing / out of range fall back per field, or entirely when the blob is unusable
const hostile = [undefined, null, '', '   ', 'nope', 'null', '[]', '0', 'true', '{', 1, true, false, [], () => {}];
for (const h of hostile) {
  const g = parseSettings(h);
  ok(g.lookSensitivity === 1 && g.invertY === false && g.stickDeadzone === 0.15 && g.fov === 58, `hostile ${JSON.stringify(h)} -> defaults`);
}
ok(parseSettings('{}').stickDeadzone === 0.15, 'object without version -> defaults');
ok(parseSettings({ lookSensitivity: 2, invertY: true, stickDeadzone: 0.2 }).lookSensitivity === 1, 'missing version -> defaults');
ok(parseSettings({ v: 2, lookSensitivity: 2, invertY: true, stickDeadzone: 0 }).lookSensitivity === 1, 'wrong version -> defaults');
ok(parseSettings('{"v":"1","lookSensitivity":2}').lookSensitivity === 1, 'string version -> defaults');

{
  const g = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.3, extra: 'ignore' });
  ok(g.lookSensitivity === 2 && g.invertY === true && g.stickDeadzone === 0.3 && g.fov === 58 && g.extra === undefined, 'valid v1 object keeps default fov when the field is missing');
}
{
  const g = parseSettings('{"v":1,"lookSensitivity":0.25,"invertY":false,"stickDeadzone":0}');
  ok(g.lookSensitivity === 0.25 && g.invertY === false && g.stickDeadzone === 0, 'inclusive range edges');
}
{
  const g = parseSettings({ v: 1, lookSensitivity: 3, stickDeadzone: 0.5 });
  ok(g.lookSensitivity === 3 && g.stickDeadzone === 0.5 && g.invertY === false, 'upper edges and missing invert');
}
{
  const g = parseSettings({ v: 1, lookSensitivity: 2.5, invertY: 'yes', stickDeadzone: '0.2' });
  ok(g.lookSensitivity === 2.5 && g.invertY === false && g.stickDeadzone === 0.15, 'non-booleans and numeric strings fall back');
}
for (const bad of [0.249, 3.001, 0, -1, NaN, Infinity, -Infinity, null, undefined]) {
  const g = parseSettings({ v: 1, lookSensitivity: bad, invertY: true, stickDeadzone: 0.2 });
  ok(g.lookSensitivity === 1 && g.invertY === true && g.stickDeadzone === 0.2, `sensitivity ${bad} falls back, other fields kept`);
}
for (const bad of [-0.01, 0.5001, 1, 2, NaN, Infinity, '0.15', null]) {
  const g = parseSettings({ v: 1, lookSensitivity: 1.5, invertY: true, stickDeadzone: bad });
  ok(g.stickDeadzone === 0.15 && g.lookSensitivity === 1.5 && g.invertY === true, `deadzone ${bad} falls back, other fields kept`);
}
ok(parseSettings({ v: 1, invertY: false }).invertY === false, 'explicit invert false');
ok(parseSettings({ v: 1, fov: 58 }).fov === 58 && parseSettings({ v: 1, fov: 100 }).fov === 100, 'fov range edges');
ok(parseSettings({ v: 1, fov: 75.5 }).fov === 75.5, 'fov accepts an in-range fraction');
for (const bad of [57.999, 100.001, 0, 30, 180, NaN, Infinity, -Infinity, '70', null, undefined, false]) {
  const g = parseSettings({ v: 1, lookSensitivity: 1.5, invertY: true, stickDeadzone: 0.2, fov: bad });
  ok(g.fov === 58 && g.lookSensitivity === 1.5 && g.invertY === true && g.stickDeadzone === 0.2, `fov ${bad} falls back to 58, other fields kept`);
}
ok(parseSettings({ v: 2, fov: 80, lookSensitivity: 2 }).fov === 58, 'wrong version drops a valid fov');
ok(parseSettings({ v: 1, invertY: 1 }).invertY === false, 'invert 1 is not true');

// --- render resolution: 1 is 100% of today's pixel ratio. Missing or broken falls back; other fields stay.
ok(DEFAULT_SETTINGS.renderScale === 1, 'render resolution defaults to 100%');
{
  const copy = defaultSettings();
  copy.renderScale = 0.5;
  ok(defaultSettings().renderScale === 1 && DEFAULT_SETTINGS.renderScale === 1, 'defaultSettings() copies render resolution');
}
for (const h of hostile) ok(parseSettings(h).renderScale === 1, `hostile ${JSON.stringify(h)} render resolution -> 100%`);
{
  const g = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.3, fov: 73 });
  ok(g.renderScale === 1 && g.fov === 73 && g.lookSensitivity === 2 && g.invertY === true && g.stickDeadzone === 0.3, 'v1 blob without render resolution stays at 100% and keeps the rest');
}
ok(parseSettings({ v: 1, renderScale: 0.5 }).renderScale === 0.5 && parseSettings({ v: 1, renderScale: 1 }).renderScale === 1, 'render resolution range edges');
ok(parseSettings({ v: 1, renderScale: 0.75 }).renderScale === 0.75, 'render resolution accepts an in-range fraction');
for (const bad of [0.499, 1.001, 0, 0.25, 2, 50, 100, NaN, Infinity, -Infinity, '0.5', null, undefined, false]) {
  const g = parseSettings({ v: 1, lookSensitivity: 1.5, invertY: true, stickDeadzone: 0.2, fov: 80, renderScale: bad });
  ok(g.renderScale === 1 && g.fov === 80 && g.lookSensitivity === 1.5 && g.invertY === true && g.stickDeadzone === 0.2, `render resolution ${bad} falls back to 100%, other fields kept`);
}
ok(parseSettings({ v: 2, renderScale: 0.5, lookSensitivity: 2 }).renderScale === 1, 'wrong version drops a valid render resolution');

// --- HUD and sound: default on. Older v1 blobs omit them. Only explicit false turns them off.
{
  const copy = defaultSettings();
  copy.showHud = false; copy.sound = false;
  ok(defaultSettings().showHud === true && defaultSettings().sound === true && DEFAULT_SETTINGS.showHud === true && DEFAULT_SETTINGS.sound === true, 'defaultSettings() copies HUD and sound independently');
}
for (const h of hostile) {
  const g = parseSettings(h);
  ok(g.showHud === true && g.sound === true, `hostile ${JSON.stringify(h)} HUD and sound -> on`);
}
{
  const g = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.3, fov: 73, renderScale: 0.7 });
  ok(g.showHud === true && g.sound === true && g.fov === 73 && g.renderScale === 0.7 && g.lookSensitivity === 2 && g.invertY === true && g.stickDeadzone === 0.3, 'v1 blob without HUD or sound stays on and keeps the rest');
}
ok(parseSettings({ v: 1, showHud: true, sound: true }).showHud === true && parseSettings({ v: 1, showHud: true, sound: true }).sound === true, 'explicit HUD and sound true');
ok(parseSettings({ v: 1, showHud: false }).showHud === false && parseSettings({ v: 1, showHud: false }).sound === true, 'explicit showHud false keeps sound on');
ok(parseSettings({ v: 1, sound: false }).sound === false && parseSettings({ v: 1, sound: false }).showHud === true, 'explicit sound false keeps HUD on');
ok(parseSettings({ v: 1, showHud: false, sound: false }).showHud === false && parseSettings({ v: 1, showHud: false, sound: false }).sound === false, 'both explicit false');
for (const bad of [0, 1, 'false', 'true', '0', '', null, undefined, [], {}]) {
  const g = parseSettings({ v: 1, lookSensitivity: 1.5, invertY: true, stickDeadzone: 0.2, fov: 80, renderScale: 0.6, showHud: bad, sound: bad });
  ok(g.showHud === true && g.sound === true && g.fov === 80 && g.renderScale === 0.6 && g.lookSensitivity === 1.5 && g.invertY === true && g.stickDeadzone === 0.2, `HUD/sound ${JSON.stringify(bad)} falls back to on, other fields kept`);
}
ok(parseSettings({ v: 2, showHud: false, sound: false, lookSensitivity: 2 }).showHud === true && parseSettings({ v: 2, showHud: false, sound: false }).sound === true, 'wrong version drops explicit HUD and sound false');

// --- storage: missing, throwing, and round-trip
function mem(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, dump: () => Object.fromEntries(m) };
}
ok(loadSettings(null).lookSensitivity === 1 && loadSettings(undefined).stickDeadzone === 0.15 && loadSettings({}).invertY === false, 'missing storage -> defaults');
ok(loadSettings({ getItem() { throw new Error('denied'); } }).lookSensitivity === 1, 'getItem throw -> defaults');
ok(saveSettings(null, defaultSettings()) === false, 'save without storage returns false');
ok(saveSettings({ setItem() { throw new Error('quota'); } }, defaultSettings()) === false, 'setItem throw returns false');
{
  const s = mem();
  const want = parseSettings({ v: 1, lookSensitivity: 0.25, invertY: true, stickDeadzone: 0.4 });
  ok(saveSettings(s, want) === true, 'save returns true');
  const raw = s.dump()[STORAGE_KEY];
  ok(typeof raw === 'string' && JSON.parse(raw).v === 1, 'saved blob is versioned JSON');
  const got = loadSettings(s);
  ok(got.lookSensitivity === 0.25 && got.invertY === true && got.stickDeadzone === 0.4, 'round trip');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":9,"invertY":true,"stickDeadzone":0.2}' });
  const got = loadSettings(s);
  ok(got.lookSensitivity === 1 && got.invertY === true && got.stickDeadzone === 0.2, 'load clamps an out-of-range sensitivity');
}
{
  const s = mem({ [STORAGE_KEY]: 'not-json' });
  ok(loadSettings(s).stickDeadzone === 0.15, 'load ignores corrupt JSON');
}
{
  const s = mem();
  saveSettings(s, { v: 99, lookSensitivity: 80, invertY: 'no', stickDeadzone: -4, extra: 1 });
  const got = loadSettings(s);
  ok(got.lookSensitivity === 1 && got.invertY === false && got.stickDeadzone === 0.15 && got.fov === 58, 'save writes parsed defaults when given garbage');
}
{
  const s = mem();
  const want = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.2, fov: 73 });
  ok(saveSettings(s, want) === true, 'save with fov returns true');
  const raw = JSON.parse(s.dump()[STORAGE_KEY]);
  ok(raw.v === 1 && raw.fov === 73 && raw.lookSensitivity === 2, 'saved blob keeps fov');
  const got = loadSettings(s);
  ok(got.fov === 73 && got.lookSensitivity === 2 && got.invertY === true && got.stickDeadzone === 0.2, 'fov round trip');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.25,"invertY":true,"stickDeadzone":0.2}' });
  const got = loadSettings(s);
  ok(got.fov === 58 && got.lookSensitivity === 1.25 && got.invertY === true && got.stickDeadzone === 0.2, 'old blob without fov defaults fov and keeps the rest');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.5,"invertY":false,"stickDeadzone":0.2,"fov":140}' });
  ok(loadSettings(s).fov === 58 && loadSettings(s).lookSensitivity === 1.5, 'load replaces an out-of-range fov with 58');
}
{
  const s = mem({ [STORAGE_KEY]: 'not-json' });
  ok(loadSettings(s).fov === 58, 'corrupt JSON defaults fov');
}
{
  const s = mem();
  saveSettings(s, { lookSensitivity: 2, invertY: false, stickDeadzone: 0.15, fov: 40 });
  ok(loadSettings(s).fov === 58 && loadSettings(s).lookSensitivity === 2, 'save writes the default fov when given an out-of-range value');
}
{
  const s = mem();
  const want = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.2, fov: 73, renderScale: 0.5 });
  ok(saveSettings(s, want) === true, 'save with render resolution returns true');
  const raw = JSON.parse(s.dump()[STORAGE_KEY]);
  ok(raw.v === 1 && raw.renderScale === 0.5 && raw.fov === 73 && raw.lookSensitivity === 2, 'saved blob keeps render resolution');
  const got = loadSettings(s);
  ok(got.renderScale === 0.5 && got.fov === 73 && got.lookSensitivity === 2 && got.invertY === true && got.stickDeadzone === 0.2, 'render resolution round trip');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.25,"invertY":true,"stickDeadzone":0.2,"fov":80}' });
  const got = loadSettings(s);
  ok(got.renderScale === 1 && got.fov === 80 && got.lookSensitivity === 1.25 && got.invertY === true && got.stickDeadzone === 0.2, 'old blob without render resolution stays at 100% and keeps fov');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.5,"invertY":false,"stickDeadzone":0.2,"fov":70,"renderScale":0.1}' });
  ok(loadSettings(s).renderScale === 1 && loadSettings(s).fov === 70 && loadSettings(s).lookSensitivity === 1.5, 'load replaces an out-of-range render resolution with 100%');
}
{
  const s = mem();
  saveSettings(s, { lookSensitivity: 2, invertY: false, stickDeadzone: 0.15, fov: 58, renderScale: 4 });
  ok(loadSettings(s).renderScale === 1 && loadSettings(s).lookSensitivity === 2, 'save writes 100% when given an out-of-range render resolution');
}
{
  const s = mem();
  const want = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.2, fov: 73, renderScale: 0.5, showHud: false, sound: false });
  ok(saveSettings(s, want) === true, 'save with HUD and sound off returns true');
  const raw = JSON.parse(s.dump()[STORAGE_KEY]);
  ok(raw.v === 1 && raw.showHud === false && raw.sound === false && raw.fov === 73 && raw.renderScale === 0.5, 'saved blob keeps HUD and sound false');
  const got = loadSettings(s);
  ok(got.showHud === false && got.sound === false && got.fov === 73 && got.renderScale === 0.5 && got.lookSensitivity === 2 && got.invertY === true && got.stickDeadzone === 0.2, 'HUD and sound round trip');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.25,"invertY":true,"stickDeadzone":0.2,"fov":80,"renderScale":0.7}' });
  const got = loadSettings(s);
  ok(got.showHud === true && got.sound === true && got.fov === 80 && got.renderScale === 0.7 && got.lookSensitivity === 1.25 && got.invertY === true && got.stickDeadzone === 0.2, 'old blob without HUD or sound stays on and keeps the rest');
}
{
  const s = mem({ [STORAGE_KEY]: '{"v":1,"lookSensitivity":1.5,"invertY":false,"stickDeadzone":0.2,"fov":70,"renderScale":0.8,"showHud":"no","sound":0}' });
  const got = loadSettings(s);
  ok(got.showHud === true && got.sound === true && got.fov === 70 && got.lookSensitivity === 1.5, 'load replaces non-boolean HUD and sound with on');
}
{
  const s = mem();
  saveSettings(s, { lookSensitivity: 2, invertY: false, stickDeadzone: 0.15, fov: 58, renderScale: 1, showHud: false, sound: false });
  ok(loadSettings(s).showHud === false && loadSettings(s).sound === false && loadSettings(s).lookSensitivity === 2, 'save writes explicit HUD and sound false');
}
{
  const s = mem();
  saveSettings(s, { lookSensitivity: 2, invertY: false, stickDeadzone: 0.15, fov: 58, renderScale: 1 });
  ok(loadSettings(s).showHud === true && loadSettings(s).sound === true && loadSettings(s).lookSensitivity === 2, 'save writes HUD and sound on when those fields are omitted');
}

// --- fov: default keeps every current player camera; any other value replaces cabin and chase
ok(builtinFov('cabin', 1280, 720) === 58 && builtinFov('cabin', 720, 1280) === 62 && builtinFov('cabin', 800, 800) === 58, 'cabin builtin fov, square counts as landscape');
ok(builtinFov('chase', 1280, 720) === 55 && builtinFov('chase', 720, 1280) === 68 && builtinFov('chase', 800, 800) === 68, 'chase builtin fov, square counts as portrait');
{
  const d = defaultSettings();
  ok(playFovOverride(d) === null && playFovOverride(parseSettings({ v: 1 })) === null, 'default fov does not override the cameras');
  ok(activeFov(d, 'cabin', 1280, 720) === 58 && activeFov(d, 'cabin', 400, 800) === 62, 'default cabin fov matches today');
  ok(activeFov(d, 'chase', 1280, 720) === 55 && activeFov(d, 'chase', 400, 800) === 68, 'default chase fov matches today');
  const wide = parseSettings({ v: 1, fov: 80, lookSensitivity: 1, invertY: false, stickDeadzone: 0.15 });
  ok(playFovOverride(wide) === 80, 'a chosen fov is the override');
  ok(activeFov(wide, 'cabin', 1280, 720) === 80 && activeFov(wide, 'cabin', 400, 800) === 80 && activeFov(wide, 'chase', 1920, 1080) === 80 && activeFov(wide, 'chase', 400, 900) === 80, 'a chosen fov replaces cabin and chase at any aspect');
  ok(playFovOverride(parseSettings({ v: 1, fov: 58 })) === null && activeFov(parseSettings({ v: 1, fov: 100 }), 'chase', 1280, 720) === 100, '58 stays on the built-in rules; 100 applies');
}

// --- look scale. Default multipliers are 1, so the signs already in index.html stay put.
{
  const s = lookScale(defaultSettings());
  ok(s.yaw === 1 && s.pitch === 1, 'default look scale is 1, 1');
}
{
  const s = lookScale(parseSettings({ v: 1, lookSensitivity: 2, invertY: false, stickDeadzone: 0.15 }));
  ok(s.yaw === 2 && s.pitch === 2, 'sensitivity scales yaw and pitch');
}
{
  const s = lookScale(parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.15 }));
  ok(s.yaw === 2 && s.pitch === -2, 'invert Y flips pitch only');
}
{
  const s = lookScale(parseSettings({ v: 1, lookSensitivity: 0.25, invertY: true, stickDeadzone: 0.15 }));
  ok(s.yaw === 0.25 && s.pitch === -0.25, 'quarter scale with invert');
}

const base = defaultSettings();
{
  const d = pointerLook(10, -4, LOOK.mouse, base);
  ok(near(d.yaw, -10 * 0.004) && near(d.pitch, 4 * 0.003), 'mouse look at 1x matches movementX/Y * gains');
}
{
  const d = pointerLook(8, 6, LOOK.touch, base);
  ok(near(d.yaw, -8 * 0.005) && near(d.pitch, -6 * 0.0035), 'touch drag at 1x');
}
{
  const sens = parseSettings({ v: 1, lookSensitivity: 3, invertY: true, stickDeadzone: 0.15 });
  const d = pointerLook(2, 5, LOOK.mouse, sens);
  ok(near(d.yaw, -2 * 0.004 * 3) && near(d.pitch, -5 * 0.003 * 3 * -1), 'mouse 3x invert');
}
{
  const dt = 1 / 60, ax = 0.4, ay = -0.2;
  const d = footStickLook(ax, ay, dt, base);
  ok(near(d.yaw, -ax * 2 * dt) && near(d.pitch, -ay * 1.5 * dt), 'on-foot stick look at 1x');
  const h = helmStickLook(ax, ay, dt, base);
  ok(near(h.yaw, ax * 1.7 * dt) && near(h.pitch, ay * 1.25 * dt), 'helm stick look at 1x keeps its own sign');
  const inv = parseSettings({ v: 1, lookSensitivity: 0.5, invertY: true, stickDeadzone: 0.15 });
  const d2 = footStickLook(ax, ay, dt, inv);
  ok(near(d2.yaw, -ax * 2 * dt * 0.5) && near(d2.pitch, -ay * 1.5 * dt * 0.5 * -1), 'on-foot stick half scale invert');
  const h2 = helmStickLook(ax, ay, dt, inv);
  ok(near(h2.yaw, ax * 1.7 * dt * 0.5) && near(h2.pitch, ay * 1.25 * dt * 0.5 * -1), 'helm stick half scale invert');
}

// --- deadzone math must reproduce the formulas that used to live in index.html at DZ = 0.15
function oldAxis(v, dz) { return Math.abs(v) < dz ? 0 : v; }
function oldRadial(x, y, dz) {
  const rm = Math.hypot(x, y);
  const sm = rm < dz ? 0 : Math.min(1, (rm - dz) / (1 - dz));
  const sf = rm > 1e-9 ? -y / rm : 0, ss = rm > 1e-9 ? x / rm : 0;
  return { rm, forward: sm * sf, strafe: sm * ss };
}
const samples = [0, 0.1, 0.15, 0.149, 0.3, -0.3, 0.6, -1, 1, 1.2];
let gridBad = 0;
for (const x of samples) for (const y of samples) {
  const dz = 0.15;
  if (axisDeadzone(x, dz) !== oldAxis(x, dz)) gridBad++;
  const a = radialStick(x, y, dz), b = oldRadial(x, y, dz);
  if (!near(a.rm, b.rm) || !near(a.forward, b.forward) || !near(a.strafe, b.strafe)) gridBad++;
}
ok(gridBad === 0, 'per-axis and radial deadzone match the old DZ 0.15 formulas');
ok(axisDeadzone(0.15, 0.15) === 0.15 && axisDeadzone(0.149999, 0.15) === 0, 'deadzone is strict <');
{
  const inside = radialStick(0, -0.1, 0.15);
  ok(inside.forward === 0 && inside.strafe === 0, '10% stick is inside the default deadzone');
  const push = radialStick(0, -0.3, 0.15);
  const rm = 0.3, sm = (rm - 0.15) / (1 - 0.15);
  ok(near(push.forward, sm) && near(push.strafe, 0), '30% forward push is proportional past the deadzone');
}
{
  const wide = radialStick(0.2, 0, 0.4);
  ok(wide.forward === 0 && wide.strafe === 0, 'a raised deadzone swallows 0.2');
  const edge = radialStick(1, 0, 0);
  ok(near(edge.strafe, 1) && near(edge.forward, 0), 'zero deadzone keeps a full stick');
}

// --- render resolution pixel ratio. 100% is the formula that used to live in render.mjs applyPixels.
// Handheld caps devicePixelRatio at 1.35 and the buffer at 1280×720. Otherwise 1.6 and 1600×900.
// The result is never under 0.75 at 100%. A lower scale multiplies that ratio (so it may go under 0.75).
ok(RENDER_SCALE_MIN === 0.5 && RENDER_SCALE_MAX === 1 && RENDER_SCALE_STEP === 0.1, 'render resolution runs from 50% to 100% in steps of 10%');
function oldPixelRatio(dpr, w, h, hand) {
  let pr = Math.min(dpr || 1, hand ? 1.35 : 1.6);
  const cap = hand ? 1280 * 720 : 1600 * 900;
  if (w * h * pr * pr > cap) pr = Math.sqrt(cap / Math.max(1, w * h));
  return Math.max(0.75, Math.min(pr, hand ? 1.35 : 1.6));
}
const dprs = [undefined, 0, 1, 1.25, 1.35, 1.5, 1.6, 2, 3];
const views = [[390, 844], [1280, 720], [1920, 1080], [800, 800], [2560, 1440], [1200, 1600], [400, 700], [1, 1]];
const scales = [0.5, 0.6, 0.75, 0.9, 1];
let ratioBad = 0;
for (const hand of [false, true]) for (const dpr of dprs) for (const [w, h] of views) for (const scale of scales) {
  const base = oldPixelRatio(dpr, w, h, hand);
  const got = renderPixelRatio(dpr, w, h, hand, scale);
  const want = scale === 1 ? base : base * scale;
  if (got !== want) ratioBad++;
}
ok(ratioBad === 0, '100% matches today\'s pixel ratio exactly, and a lower scale multiplies it');
{
  const full = renderPixelRatio(2, 2560, 1440, false, 1);
  ok(full === 0.75, 'a large desktop at 100% still floors at 0.75');
  ok(renderPixelRatio(2, 2560, 1440, false, 0.5) === 0.375, '50% of that floor is half the drawing buffer, not clamped back up');
}
{
  const phone = renderPixelRatio(3, 390, 844, true, 1);
  ok(phone === 1.35, 'a phone at 100% keeps the 1.35 handheld cap');
  ok(renderPixelRatio(3, 390, 844, true, 0.5) === 0.675, '50% on that phone is half of 1.35');
}
ok(renderPixelRatio(2, 1280, 720, false) === oldPixelRatio(2, 1280, 720, false), 'a missing scale is 100%');
ok(renderPixelRatio(2, 1920, 1080, false, NaN) === oldPixelRatio(2, 1920, 1080, false), 'a non-finite scale is 100%');
{
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const renderSrc = readFileSync(new URL('../render.mjs', import.meta.url), 'utf8');
  const slider = page.match(/<input id="setres"[^>]*>/);
  ok(!!slider && slider[0].includes('type="range"') && slider[0].includes(`min="${RENDER_SCALE_MIN}"`) && slider[0].includes(`max="${RENDER_SCALE_MAX}"`) && slider[0].includes(`step="${RENDER_SCALE_STEP}"`), 'settings panel slider matches the validated range and step');
  ok(page.includes('for="setres"') && page.includes('Render resolution') && page.includes('id="setresval"') && page.includes('aria-describedby="setreshelp"'), 'render resolution has a label, a readout, and a description');
  ok(page.includes('setRenderScale'), 'live play applies the scale on the renderer');
  ok(renderSrc.includes('renderPixelRatio') && renderSrc.includes('setPixelRatio') && renderSrc.includes('setRenderScale'), 'the renderer sets pixel ratio from the shared function and can change it live');
}

// --- HUD visibility and the Self-Driving chime. ?hud=0 wins over the saved flag.
ok(effectiveShowHud(defaultSettings(), null) === true && effectiveShowHud(defaultSettings(), undefined) === true && effectiveShowHud(defaultSettings(), '1') === true, 'default settings show the HUD');
ok(effectiveShowHud({ showHud: true }, null) === true && effectiveShowHud({ showHud: false }, null) === false, 'saved showHud false hides the HUD');
ok(effectiveShowHud({ showHud: true }, '0') === false && effectiveShowHud({ showHud: false }, '0') === false && effectiveShowHud(defaultSettings(), '0') === false, '?hud=0 hides the HUD even when the setting is on');
ok(effectiveShowHud({}, null) === true && effectiveShowHud(null, null) === true && effectiveShowHud(undefined, '1') === true, 'missing settings still show the HUD');
ok(effectiveShowHud({ showHud: 0 }, null) === true && effectiveShowHud({ showHud: 'false' }, null) === true, 'non-boolean showHud still shows the HUD');
ok(shouldPlaySound(defaultSettings()) === true && shouldPlaySound({ sound: true }) === true, 'default settings play the chime');
ok(shouldPlaySound({ sound: false }) === false, 'saved sound false mutes the chime');
ok(shouldPlaySound({}) === true && shouldPlaySound(null) === true && shouldPlaySound(undefined) === true, 'missing settings still play the chime');
ok(shouldPlaySound({ sound: 0 }) === true && shouldPlaySound({ sound: 'false' }) === true, 'non-boolean sound still plays the chime');
{
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(page.includes('id="sethud"') && page.includes('for="sethud"') && page.includes('Show HUD') && page.includes('id="sethudhelp"') && page.includes('?hud=0 hides the HUD.'), 'settings panel has a Show HUD checkbox and a ?hud=0 note');
  ok(page.includes('id="setsound"') && page.includes('for="setsound"') && page.includes('Sound effects'), 'settings panel has a Sound effects checkbox');
  ok(page.includes('effectiveShowHud') && page.includes('shouldPlaySound') && page.includes('id="hud"'), 'live play uses the shared HUD and sound helpers');
  ok(page.includes('<th scope="row">U</th>') && page.includes('Show or hide the HUD'), 'controls list documents U');
}

console.log(fail ? `${fail} failed` : 'settings ok');
process.exit(fail ? 1 : 0);
