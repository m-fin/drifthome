// Player settings: parse, look scale, and stick deadzone. The sim does not import this.
// node tests/settings.mjs
import {
  DEFAULT_SETTINGS, LOOK, STORAGE_KEY, SETTINGS_VERSION, TRIGGER_HANDOFF,
  defaultSettings, parseSettings, loadSettings, saveSettings, lookScale,
  pointerLook, footStickLook, helmStickLook, axisDeadzone, radialStick,
} from '../settings.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('PASS', m); else { fail++; console.log('FAIL', m); } };
const near = (a, b, e = 1e-12) => Math.abs(a - b) <= e;

ok(STORAGE_KEY === 'drifthome.settings.v1' && SETTINGS_VERSION === 1, 'namespaced versioned storage key');
ok(DEFAULT_SETTINGS.lookSensitivity === 1 && DEFAULT_SETTINGS.invertY === false && DEFAULT_SETTINGS.stickDeadzone === 0.15, 'defaults match today (1x, no invert, DZ 0.15)');
ok(TRIGGER_HANDOFF === 0.15, 'trigger hand-off stays at the old deadzone');
ok(LOOK.mouse.yaw === 0.004 && LOOK.mouse.pitch === 0.003, 'mouse look gains');
ok(LOOK.touch.yaw === 0.005 && LOOK.touch.pitch === 0.0035, 'touch-drag look gains');
ok(LOOK.stickFoot.yaw === 2 && LOOK.stickFoot.pitch === 1.5, 'on-foot right stick gains');
ok(LOOK.stickHelm.yaw === 1.7 && LOOK.stickHelm.pitch === 1.25, 'helm right stick gains');

const fresh = defaultSettings();
fresh.lookSensitivity = 9;
ok(defaultSettings().lookSensitivity === 1 && DEFAULT_SETTINGS.lookSensitivity === 1, 'defaultSettings() is a copy');

// --- parse: invalid / missing / out of range fall back per field, or entirely when the blob is unusable
const hostile = [undefined, null, '', '   ', 'nope', 'null', '[]', '0', 'true', '{', 1, true, false, [], () => {}];
for (const h of hostile) {
  const g = parseSettings(h);
  ok(g.lookSensitivity === 1 && g.invertY === false && g.stickDeadzone === 0.15, `hostile ${JSON.stringify(h)} -> defaults`);
}
ok(parseSettings('{}').stickDeadzone === 0.15, 'object without version -> defaults');
ok(parseSettings({ lookSensitivity: 2, invertY: true, stickDeadzone: 0.2 }).lookSensitivity === 1, 'missing version -> defaults');
ok(parseSettings({ v: 2, lookSensitivity: 2, invertY: true, stickDeadzone: 0 }).lookSensitivity === 1, 'wrong version -> defaults');
ok(parseSettings('{"v":"1","lookSensitivity":2}').lookSensitivity === 1, 'string version -> defaults');

{
  const g = parseSettings({ v: 1, lookSensitivity: 2, invertY: true, stickDeadzone: 0.3, extra: 'ignore' });
  ok(g.lookSensitivity === 2 && g.invertY === true && g.stickDeadzone === 0.3 && g.extra === undefined, 'valid v1 object');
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
ok(parseSettings({ v: 1, invertY: 1 }).invertY === false, 'invert 1 is not true');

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
  ok(got.lookSensitivity === 1 && got.invertY === false && got.stickDeadzone === 0.15, 'save writes parsed defaults when given garbage');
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

console.log(fail ? `${fail} failed` : 'settings ok');
process.exit(fail ? 1 : 0);
