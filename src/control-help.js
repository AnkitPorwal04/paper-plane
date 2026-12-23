// Select help that matches the active input hardware; copy stays in strings.js.
import { t } from './strings.js';

function copyKey({ remote = false, touch = false, tilt = false, tiltAvailable = false, gamepad = false }) {
  if (remote) return gamepad ? 'help.remoteGamepad' : 'help.remote';
  if (gamepad) return touch && tilt ? 'help.tiltGamepad' : 'help.gamepad';
  if (!touch) return 'help.mouse';
  if (tilt) return 'help.tilt';
  return tiltAvailable ? 'help.dragTilt' : 'help.drag';
}

export function controlCopy(flags = {}, lang) {
  const key = copyKey(flags);
  return { help: t(lang, key), start: t(lang, `${key}Start`) };
}
