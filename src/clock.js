// The menu's Time button cycles these modes. Running modes keep the day-night clock moving at their day
// length; fixed modes freeze it (dayLength Infinity) at their phase. The first mode is the fallback for
// an unknown or missing stored choice, and the cycle wraps around.
const TIME_MODES = [
  { id: '10min', label: '10 Min', dayLength: 600 },
  { id: '30min', label: '30 Min', dayLength: 1800 },
  { id: 'sunset', label: 'Sunset', dayLength: Infinity, phase: 0.49 },
  { id: 'noon', label: 'Noon', dayLength: Infinity, phase: 0.25 },
  { id: 'night', label: 'Night', dayLength: Infinity, phase: 0.75 },
];

export const timeMode = (id) => TIME_MODES.find((m) => m.id === id) ?? TIME_MODES[0];

// Next mode in the cycle; from no mode (a custom ?day length) it starts at the first.
export function nextTimeMode(id) {
  const i = TIME_MODES.findIndex((mode) => mode.id === id);
  return TIME_MODES[(i + 1) % TIME_MODES.length];
}

// The clock a launch starts with. A custom day length overrides the stored mode for this launch only;
// a phase param sets the initial phase either way. Neither override is stored.
export function launchClock(storedId, day, phase) {
  if (day != null) return { modeId: null, dayLength: day, phase };
  const stored = timeMode(storedId);
  // A debug phase is a starting point, not a new fixed hour labelled with the old one.
  const mode = phase != null && stored.phase != null ? TIME_MODES[0] : stored;
  return { modeId: mode.id, dayLength: mode.dayLength, phase: phase ?? mode.phase };
}

export const timeLabel = (modeId, dayLength) =>
  (modeId == null ? `Time: ${dayLength}s` : `Time: ${timeMode(modeId).label}`);

// Puts a mode on a live world: fixed modes jump to their phase and refresh the sky at once; running modes
// keep the current phase and only change the day length. Nothing is recreated and no animation freezes.
export function applyTimeMode(world, mode) {
  world.dayLength = mode.dayLength;
  if (mode.phase != null) {
    world.phase = mode.phase;
    world.applyTimeOfDay();
  }
}