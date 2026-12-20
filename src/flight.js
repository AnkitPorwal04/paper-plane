// Arcade glider flight model, free of three.js so it can be unit-tested.
// Heading 0 flies towards -Z; positive heading turns left (three.js yaw convention).
export const FLIGHT = {
  maxBank: (55 * Math.PI) / 180,
  maxPitch: (35 * Math.PI) / 180,
  turnRate: 1.3, // rad/s at full bank
  minSpeed: 18,
  maxSpeed: 70,
  floor: 3,
  ceiling: 260,
};

export function createFlightState() {
  return { x: 0, y: 60, z: 0, heading: 0, pitch: 0, bank: 0, speed: 32 };
}

const ease = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

// input: { bank, pitch, throttle } with bank/pitch in [-1, 1] (right / nose up positive), throttle in [0, 1].
// terrain (optional): { floor, clear }: floor is the lowest height allowed here (ground plus clearance), clear the
// height needed to pass the land ahead. When below `clear`, the nose comes up on its own, overriding the input.
export function stepFlight(s, input, dt, terrain = null) {
  s.bank = ease(s.bank, input.bank * FLIGHT.maxBank, 4, dt);
  let pitchTarget = input.pitch * FLIGHT.maxPitch;
  let pitchRate = 3;
  if (terrain && s.y < terrain.clear) {
    const climb = Math.min(1, (terrain.clear - s.y) / 25) * FLIGHT.maxPitch;
    if (climb > pitchTarget) { pitchTarget = climb; pitchRate = 6; }
  }
  s.pitch = ease(s.pitch, pitchTarget, pitchRate, dt);
  s.heading -= FLIGHT.turnRate * Math.sin(s.bank) * dt;

  // Diving trades height for speed, climbing the reverse; the throttle sets the cruise speed.
  const cruise = FLIGHT.minSpeed + (FLIGHT.maxSpeed - FLIGHT.minSpeed) * input.throttle;
  s.speed += (-Math.sin(s.pitch) * 14 + (cruise - s.speed) * 0.6) * dt;
  s.speed = Math.max(FLIGHT.minSpeed, Math.min(FLIGHT.maxSpeed, s.speed));

  const horizontal = Math.cos(s.pitch) * s.speed * dt;
  s.x -= Math.sin(s.heading) * horizontal;
  s.z -= Math.cos(s.heading) * horizontal;
  s.y += Math.sin(s.pitch) * s.speed * dt;

  // Soft floor and ceiling: skim off the water instead of crashing.
  if (s.y < FLIGHT.floor) { s.y = FLIGHT.floor; s.pitch = Math.max(s.pitch, 0); }
  // Over land, ease up to the floor rather than snapping, so a missed slope lifts the plane instead of teleporting it.
  if (terrain && s.y < terrain.floor) {
    s.y += (terrain.floor - s.y) * (1 - Math.exp(-10 * dt));
    s.pitch = Math.max(s.pitch, 0);
  }
  if (s.y > FLIGHT.ceiling) { s.y = FLIGHT.ceiling; s.pitch = Math.min(s.pitch, 0); }
  return s;
}
