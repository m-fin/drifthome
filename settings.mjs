// Player settings. Pure: no DOM, no localStorage, no sim state.
// Live play maps mouse, touch-drag, and right-stick look through here, and applies the stick deadzone.
// The scripted demo and headless replays never import this, so seeds 1–8 stay on the old inputs.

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

export const DEFAULT_SETTINGS = Object.freeze({
  lookSensitivity: 1,
  invertY: false,
  stickDeadzone: 0.15,
});

const SENS_MIN = 0.25, SENS_MAX = 3, DZ_MIN = 0, DZ_MAX = 0.5;

export function defaultSettings() {
  return { lookSensitivity: DEFAULT_SETTINGS.lookSensitivity, invertY: DEFAULT_SETTINGS.invertY, stickDeadzone: DEFAULT_SETTINGS.stickDeadzone };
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
    });
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: SETTINGS_VERSION, ...clean }));
    return true;
  } catch {
    return false;
  }
}

// yaw stays positive. pitch is negative when invert Y is on, so existing look signs flip only on that axis.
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
