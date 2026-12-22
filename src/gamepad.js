// Standard-mapped controllers only: unknown layouts must not fire menu actions.
import { axis } from './tilt.js';

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const number = (value) => Number.isFinite(value) ? value : 0;
const trigger = (button) => clamp(number(button?.value), 0, 1);
const pressed = (button) => !!button?.pressed || trigger(button) >= 0.5;

// The D-pad takes priority over the stick; a stick deflection selects one axis,
// and must return near centre before it can navigate again (no focus jitter).
function menuDirection(pad) {
  const dx = Number(pressed(pad.buttons?.[15])) - Number(pressed(pad.buttons?.[14]));
  const dy = Number(pressed(pad.buttons?.[13])) - Number(pressed(pad.buttons?.[12]));
  if (dx || dy) return dx ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  const x = number(pad.axes?.[0]);
  const y = number(pad.axes?.[1]);
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.55) return null;
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
}

function menuNeutral(pad) {
  for (let i = 12; i <= 15; i++) if (pressed(pad.buttons?.[i])) return false;
  return Math.max(Math.abs(number(pad.axes?.[0])), Math.abs(number(pad.axes?.[1]))) < 0.35;
}

export class GamepadInput {
  constructor() {
    this.active = false;
    this.id = null;
    this.ok = false;
    this.start = false;
    this.last = null;
    this.menuHeld = false;
    this.result = { bank: 0, pitch: 0, throttleDelta: 0, ok: false, start: false, active: false, navigate: null };
  }

  release() { this.active = false; }

  update(pads, now) {
    let pad = null;
    for (let i = 0; i < (pads?.length ?? 0); i++) {
      const candidate = pads[i];
      if (candidate?.connected && candidate.mapping === 'standard') {
        pad = candidate;
        break;
      }
    }
    if (!pad) {
      this.active = false;
      this.id = null;
      this.ok = this.start = this.menuHeld = false;
      this.last = null;
      return null;
    }
    const id = String(pad.index) + ':' + pad.id;
    if (id !== this.id) {
      this.active = false;
      this.ok = this.start = this.menuHeld = false;
      this.last = null;
      this.id = id;
    }
    const dt = this.last === null ? 0 : clamp((now - this.last) / 1000, 0, 0.05);
    this.last = now;

    const bank = axis(number(pad.axes?.[0]), 0.12, 1);
    const pitch = axis(-number(pad.axes?.[1]), 0.12, 1);
    const speed = trigger(pad.buttons?.[7]) - trigger(pad.buttons?.[6]);
    const okHeld = pressed(pad.buttons?.[0]);
    const startHeld = pressed(pad.buttons?.[9]);
    const ok = okHeld && !this.ok;
    const start = startHeld && !this.start;
    this.ok = okHeld;
    this.start = startHeld;
    if (bank || pitch || speed || ok || start) this.active = true;

    let navigate = null;
    if (menuNeutral(pad)) this.menuHeld = false;
    else if (!this.menuHeld) {
      navigate = menuDirection(pad);
      if (navigate) this.menuHeld = true;
    }
    const result = this.result;
    result.bank = bank;
    result.pitch = pitch;
    result.throttleDelta = speed * 0.6 * dt;
    result.ok = ok;
    result.start = start;
    result.active = this.active;
    result.navigate = navigate;
    return result;
  }
}

export function connectedGamepads() {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    // A browser can disallow the Gamepad API (e.g. in an embedded document).
    return [];
  }
}
