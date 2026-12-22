// Standard-mapped controllers only: unknown layouts must not fire menu actions.
import { axis } from './tilt.js';

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const number = (value) => Number.isFinite(value) ? value : 0;
const trigger = (button) => clamp(number(button?.value), 0, 1);
const pressed = (button) => !!button?.pressed || trigger(button) >= 0.5;

export class GamepadInput {
  constructor() {
    this.active = false;
    this.id = null;
    this.ok = false;
    this.start = false;
    this.last = null;
  }

  release() { this.active = false; }

  update(pads, now) {
    const pad = Array.from(pads ?? []).find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      this.active = false;
      this.id = null;
      this.ok = this.start = false;
      this.last = null;
      return null;
    }
    const id = String(pad.index) + ':' + pad.id;
    if (id !== this.id) {
      this.active = false;
      this.ok = this.start = false;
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

    return { bank, pitch, throttleDelta: speed * 0.6 * dt, ok, start, active: this.active };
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
