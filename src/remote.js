// Magic Remote motion sensor over the Luna bus (packaged webOS app only).
// What the probe found on the G3 (webOS 11.2):
// - subscribing while the remote sleeps fails with 1003 "Magic Remote is not Ready";
// - readings only flow while the pointer is on screen; it hides after ~2 s without movement,
//   and resubscribing does not bring the data back until the remote moves again.
const MRCU = 'luna://com.webos.service.mrcu';

export class MotionSensor {
  constructor(onReading) {
    this.onReading = onReading;
    this.available = !!(window.webOS?.service && window.PalmServiceBridge);
    this.handle = null;
    this.poll = null;
    this.lastAt = 0;
  }

  request(method, parameters, onSuccess, onFailure) {
    return window.webOS.service.request(MRCU, { method, parameters, onSuccess, onFailure });
  }

  start() {
    if (!this.available || this.poll) return;
    const check = () => this.request('sensor2/getSensorState', {}, (r) => {
      if (r.isAlive && !this.handle) this.subscribe();
    });
    check();
    this.poll = setInterval(check, 1000);
  }

  subscribe() {
    this.handle = this.request('sensor2/getSensorEventData', { sensorType: 'all', subscribe: true }, (r) => {
      if (r.subscribed !== undefined) {
        // The subscription reply carries all-zero placeholder readings.
        if (r.subscribed) this.request('sensor2/setSensorInterval', { interval: 16 });
        return;
      }
      if (!r.gravity) return;
      this.lastAt = performance.now();
      this.onReading(r);
    }, () => { this.handle = null; });
  }

  stop() {
    clearInterval(this.poll);
    this.poll = null;
    if (!this.handle) return;
    this.handle.cancel?.();
    this.handle = null;
    this.request('sensor2/cancelSensorDataSubscribe', {});
  }

  fresh(now, maxAgeMs = 300) {
    return this.lastAt > 0 && now - this.lastAt < maxAgeMs;
  }
}
