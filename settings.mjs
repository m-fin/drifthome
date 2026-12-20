// Player settings. Pure: no DOM, no localStorage, no sim state.
// Live play maps mouse, touch-drag, and right-stick look through here, and applies the stick deadzone.
// index.html is the only caller of loadSettings. ?demo=1, capture, and headless replays use defaultSettings()
// or never read storage, so seeds 1–8 stay on the old inputs. render.mjs imports builtinFov and renderPixelRatio.

export const STORAGE_KEY = 'drifthome.settings.v1';
export const SETTINGS_VERSION = 1;
// LT/RT hand-off from Self-Driving. Sticks use stickDeadzone; triggers stay at the original threshold.
export const TRIGGER_HANDOFF = 0.15;

// Gains that used to be inlined in index.html. pointerLook / *StickLook multiply these by lookScale.
export const LOOK = Object.freeze({
  mouse: Object.freeze({ yaw: 0.004, pitch: 0.003 }),
  touch: Object.freeze({ yaw: 0.005, pitch: 0.0035 }),
  stickFoot: Object.freeze({ yaw: 2, pitch: 1.5 }), // radians per second at full deflection
  stickHelm: Object.freeze({ yaw: 1.7, pitch: 1.25 }),
});

// fov 58 is the landscape cabin camera the game already draws (render.mjs replaces the
// PerspectiveCamera constructor's 60/75 with 58 landscape / 62 portrait before the first frame).
// Chase is 55 landscape / 68 portrait (space.mjs). Those four stay in place while fov is 58.
export const FOV_MIN = 58, FOV_MAX = 100;
export const BASE_FOV = Object.freeze({
  cabin: Object.freeze({ landscape: 58, portrait: 62 }),
  chase: Object.freeze({ landscape: 55, portrait: 68 }),
});

// renderScale 1 is 100% of the pixel ratio live play already uses (see renderPixelRatio).
// The slider steps by 0.1. Any finite value from 0.5 through 1 is kept; anything else falls back to 1.
export const RENDER_SCALE_MIN = 0.5, RENDER_SCALE_MAX = 1, RENDER_SCALE_STEP = 0.1;

export const DEFAULT_SETTINGS = Object.freeze({
  lookSensitivity: 1,
  invertY: false,
  stickDeadzone: 0.15,
  fov: 58,
  renderScale: 1,
  showHud: true,
  sound: true,
});

const SENS_MIN = 0.25, SENS_MAX = 3, DZ_MIN = 0, DZ_MAX = 0.5;

export function defaultSettings() {
  return { lookSensitivity: DEFAULT_SETTINGS.lookSensitivity, invertY: DEFAULT_SETTINGS.invertY, stickDeadzone: DEFAULT_SETTINGS.stickDeadzone, fov: DEFAULT_SETTINGS.fov, renderScale: DEFAULT_SETTINGS.renderScale, showHud: DEFAULT_SETTINGS.showHud, sound: DEFAULT_SETTINGS.sound };
}

function pickNum(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return fallback;
  return value;
}

// Accepts a stored JSON string or an object. A bad blob, a wrong version, or a throw
// returns defaults. A version-1 blob keeps the valid fields and replaces the rest.
export function parseSettings(raw) {
  try {
    let data = raw;
    if (typeof raw === 'string') data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return defaultSettings();
    if (data.v !== SETTINGS_VERSION) return defaultSettings();
    return {
      lookSensitivity: pickNum(data.lookSensitivity, SENS_MIN, SENS_MAX, DEFAULT_SETTINGS.lookSensitivity),
      invertY: data.invertY === true,
      stickDeadzone: pickNum(data.stickDeadzone, DZ_MIN, DZ_MAX, DEFAULT_SETTINGS.stickDeadzone),
      fov: pickNum(data.fov, FOV_MIN, FOV_MAX, DEFAULT_SETTINGS.fov),
      renderScale: pickNum(data.renderScale, RENDER_SCALE_MIN, RENDER_SCALE_MAX, DEFAULT_SETTINGS.renderScale),
      showHud: data.showHud !== false,
      sound: data.sound !== false,
    };
  } catch {
    return defaultSettings();
  }
}

export function loadSettings(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return defaultSettings();
    return parseSettings(storage.getItem(STORAGE_KEY));
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(storage, settings) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    const src = settings && typeof settings === 'object' ? settings : {};
    const clean = parseSettings({
      v: SETTINGS_VERSION,
      lookSensitivity: src.lookSensitivity,
      invertY: src.invertY,
      stickDeadzone: src.stickDeadzone,
      fov: src.fov,
      renderScale: src.renderScale,
      showHud: src.showHud,
      sound: src.sound,
    });
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: SETTINGS_VERSION, ...clean }));
    return true;
  } catch {
    return false;
  }
}

// yaw stays positive. pitch is negative when invert Y is on, so existing look signs flip only on that axis.
// Cabin is portrait only when the view is taller than it is wide (a square stays 58).
// Chase is landscape only when the view is wider than it is tall (a square stays 68).
export function builtinFov(kind, width, height) {
  const row = kind === 'chase' ? BASE_FOV.chase : BASE_FOV.cabin;
  if (kind === 'chase') return width > height ? row.landscape : row.portrait;
  return width < height ? row.portrait : row.landscape;
}

// Degrees for that camera. The default fov keeps today's aspect rules; any other value replaces both.
export function activeFov(settings, kind, width, height) {
  const fov = settings && settings.fov;
  if (typeof fov !== 'number' || fov === DEFAULT_SETTINGS.fov) return builtinFov(kind, width, height);
  return fov;
}

// null tells the renderer to keep the built-in aspect FOVs. A number overrides cabin and chase.
export function playFovOverride(settings) {
  const fov = settings && settings.fov;
  if (typeof fov !== 'number' || fov === DEFAULT_SETTINGS.fov) return null;
  return fov;
}

// Drawing-buffer scale for live play. renderScale 1 (or anything that is not a positive finite number)
// is the ratio render.mjs used before this setting:
//   min(devicePixelRatio, 1.35 handheld / 1.6 otherwise),
//   then a pixel budget of 1280×720 handheld / 1600×900 otherwise,
//   then a floor of 0.75.
// A lower renderScale multiplies that ratio, so 50% can go under the 0.75 floor.
// Stills, captures, and pinned ?w/?h keep a 1:1 buffer and do not call this.
export function renderPixelRatio(dpr, width, height, handheld, renderScale = 1) {
  const hand = !!handheld;
  let pr = Math.min(dpr || 1, hand ? 1.35 : 1.6);
  const cap = hand ? 1280 * 720 : 1600 * 900;
  if (width * height * pr * pr > cap) pr = Math.sqrt(cap / Math.max(1, width * height));
  pr = Math.max(0.75, Math.min(pr, hand ? 1.35 : 1.6));
  const scale = typeof renderScale === 'number' && Number.isFinite(renderScale) && renderScale > 0 ? renderScale : 1;
  return scale === 1 ? pr : pr * scale;
}

// ?hud=0 always hides the HUD. Otherwise the saved Show HUD flag, defaulting to on.
export function effectiveShowHud(settings, urlHudParam) {
  if (urlHudParam === '0') return false;
  return settings?.showHud !== false;
}

// Self-Driving chime. Missing or non-boolean sound stays on; only explicit false mutes it.
export function shouldPlaySound(settings) {
  return settings?.sound !== false;
}

export function lookScale(settings) {
  const s = settings.lookSensitivity;
  return { yaw: s, pitch: settings.invertY ? -s : s };
}

export function pointerLook(dx, dy, gains, settings) {
  const sc = lookScale(settings);
  return { yaw: -dx * gains.yaw * sc.yaw, pitch: -dy * gains.pitch * sc.pitch };
}

export function footStickLook(ax, ay, dt, settings) {
  const sc = lookScale(settings);
  return { yaw: -ax * LOOK.stickFoot.yaw * dt * sc.yaw, pitch: -ay * LOOK.stickFoot.pitch * dt * sc.pitch };
}

// Helm stick look is added, not subtracted. Default scale keeps that sign; invert Y still flips pitch.
export function helmStickLook(ax, ay, dt, settings) {
  const sc = lookScale(settings);
  return { yaw: ax * LOOK.stickHelm.yaw * dt * sc.yaw, pitch: ay * LOOK.stickHelm.pitch * dt * sc.pitch };
}

// Per-axis deadzone, unscaled: values under the threshold become 0, the rest pass through. Strict <.
export function axisDeadzone(v, deadzone) {
  const n = +v;
  if (!Number.isFinite(n)) return 0;
  return Math.abs(n) < deadzone ? 0 : n;
}

// Radial deadzone then proportional magnitude, matching the left-stick move curve.
// forward is -y (stick up), strafe is +x. rm <= 1e-9 contributes no direction.
export function radialStick(x, y, deadzone) {
  const rx = Number.isFinite(+x) ? +x : 0;
  const ry = Number.isFinite(+y) ? +y : 0;
  const rm = Math.hypot(rx, ry);
  const denom = 1 - deadzone;
  const sm = rm < deadzone || denom <= 0 ? 0 : Math.min(1, (rm - deadzone) / denom);
  const sf = rm > 1e-9 ? -ry / rm : 0;
  const ss = rm > 1e-9 ? rx / rm : 0;
  return { rm, sm, forward: sm * sf, strafe: sm * ss };
}
