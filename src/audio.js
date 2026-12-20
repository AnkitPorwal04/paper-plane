// All sound, made live with Web Audio (no files): calm generative music, wind that follows the
// plane's speed, and a chime for each ring. Music and sounds have their own on/off switches.
// Two styles (per scene): 'calm' (pads and loose bells, a bell chime) and 'musicbox' (the same pads under a
// music-box arpeggio of the current chord, a bubbly pop with sparkles for each ring).
const CHORD_SECONDS = 9;
const ARP_STEP = 0.36; // seconds between music-box notes
const ARP_PATTERN = [0, 1, 2, 3, 4, 3, 2, 1];
const SPARKLE = [93, 98, 100]; // A, D, E high up
// D major loop: Dmaj9, Bm11, Gmaj9, A6sus (MIDI notes).
const CHORDS = [
  [50, 57, 61, 64, 66],
  [47, 54, 57, 62, 64],
  [43, 50, 57, 59, 66],
  [45, 52, 57, 59, 64],
];
const BELLS = [74, 76, 78, 81, 83, 86, 88]; // D major pentatonic, upper register
const CHIME = [86, 90, 93]; // D, F#, A
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class SoundScape {
  constructor() {
    this.musicOn = localStorage.getItem('music') !== '0';
    this.soundsOn = localStorage.getItem('sounds') !== '0';
    this.ctx = null;
    this.timer = null;
    this.windAt = 0;
    this.style = 'calm';
    this.arp = 0;
    this.chordLog = []; // [{ t, notes }] of recently scheduled chords, to find the one sounding at a given time
  }

  setStyle(style) {
    this.style = style;
  }

  build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.musicBus = this.bus(0);
    this.sfxBus = this.bus(0);

    // Two darkened echoes shared by bells and chimes: space without a convolution reverb's CPU cost.
    this.echo = ctx.createGain();
    this.echo.gain.value = 0.5;
    for (const [time, feedback] of [[0.45, 0.38], [0.67, 0.3]]) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = time;
      const tone = this.filter('lowpass', 2200);
      const fb = ctx.createGain();
      fb.gain.value = feedback;
      this.echo.connect(delay);
      delay.connect(tone);
      tone.connect(fb);
      fb.connect(delay);
      tone.connect(this.master);
    }

    // Pads share one low-pass filter whose cutoff breathes slowly.
    this.padFilter = this.filter('lowpass', 850, 0.4);
    this.lfo(0.05, 300, this.padFilter.frequency);
    this.padFilter.connect(this.musicBus);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.buildWind();

    this.chord = 0;
    this.nextChordAt = ctx.currentTime + 0.1;
    this.nextBellAt = ctx.currentTime + 4;
  }

  bus(level) {
    const g = this.ctx.createGain();
    g.gain.value = level;
    g.connect(this.master);
    return g;
  }

  filter(type, frequency, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  }

  lfo(rate, depth, param) {
    const osc = this.ctx.createOscillator();
    osc.frequency.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = depth;
    osc.connect(g);
    g.connect(param);
    osc.start();
  }

  // Two looped noise layers: a low rush and an airy band. Slow, out-of-step LFOs make gentle gusts.
  buildWind() {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    this.windLow = this.filter('lowpass', 380);
    this.windAir = this.filter('bandpass', 900, 0.6);
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    const lowLevel = this.ctx.createGain();
    lowLevel.gain.value = 0.9;
    const airLevel = this.ctx.createGain();
    airLevel.gain.value = 0.35;
    source.connect(this.windLow);
    source.connect(this.windAir);
    this.windLow.connect(lowLevel);
    this.windAir.connect(airLevel);
    lowLevel.connect(this.windGain);
    airLevel.connect(this.windGain);
    this.lfo(0.07, 0.25, lowLevel.gain);
    this.lfo(0.11, 0.15, airLevel.gain);
    this.lfo(0.13, 250, this.windAir.frequency);
    this.windGain.connect(this.sfxBus);
    source.start();
  }

  // Starts or resumes audio. Call it again from a click or key press: browsers only allow sound after one.
  start() {
    if (!this.ctx) this.build();
    if (this.ctx.state !== 'running') this.ctx.resume();
    this.applySwitches();
    if (!this.timer) {
      this.schedule();
      this.timer = setInterval(() => this.schedule(), 250);
    }
  }

  suspend() {
    clearInterval(this.timer);
    this.timer = null;
    this.ctx?.suspend();
  }

  applySwitches() {
    const now = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.7 : 0, now, this.musicOn ? 1.5 : 0.3);
    this.sfxBus.gain.setTargetAtTime(this.soundsOn ? 1 : 0, now, 0.3);
  }

  setMusic(on) {
    this.musicOn = on;
    localStorage.setItem('music', on ? '1' : '0');
    if (this.ctx) this.applySwitches();
  }

  setSounds(on) {
    this.soundsOn = on;
    localStorage.setItem('sounds', on ? '1' : '0');
    if (this.ctx) this.applySwitches();
  }

  // speed and bank in [0, 1]; called every frame, applied ten times a second.
  wind(speed, bank, flying) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.windAt < 0.1) return;
    this.windAt = now;
    const level = flying ? 0.05 + 0.13 * speed + 0.04 * bank : 0.03;
    this.windGain.gain.setTargetAtTime(level, now, 0.4);
    this.windLow.frequency.setTargetAtTime(300 + 500 * speed, now, 0.4);
    this.windAir.frequency.setTargetAtTime(800 + 1100 * speed + 300 * bank, now, 0.4);
  }

  chime() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.soundsOn) return;
    const t = this.ctx.currentTime + 0.01;
    if (this.style === 'musicbox') {
      this.pop(t);
      return;
    }
    CHIME.forEach((note, i) => this.tone(note, t + i * 0.07, 0.06, 2.2, this.sfxBus));
    // A short airy swish as the plane passes through.
    const swish = this.ctx.createBufferSource();
    swish.buffer = this.noise;
    const band = this.filter('bandpass', 600, 1.2);
    band.frequency.setValueAtTime(600, t);
    band.frequency.exponentialRampToValueAtTime(3500, t + 0.35);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.12, t + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    swish.connect(band);
    band.connect(env);
    env.connect(this.sfxBus);
    swish.start(t);
    swish.stop(t + 0.55);
  }

  // A bubbly pop (a sine dropping fast in pitch) and three quick sparkle notes.
  pop(t) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(1300, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.09);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.22, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(env);
    env.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.2);
    SPARKLE.forEach((note, i) => this.tone(note, t + 0.06 + i * 0.06, 0.04, 1.2, this.sfxBus));
  }

  schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    // Skip ahead after a suspension instead of firing every missed note at once.
    if (this.nextChordAt < ctx.currentTime - 1) this.nextChordAt = ctx.currentTime + 0.1;
    if (this.nextBellAt < ctx.currentTime - 1) this.nextBellAt = ctx.currentTime + 1;
    const horizon = ctx.currentTime + 1.5;
    while (this.nextChordAt < horizon) {
      this.playChord(CHORDS[this.chord % CHORDS.length], this.nextChordAt);
      this.chord++;
      this.nextChordAt += CHORD_SECONDS;
    }
    while (this.nextBellAt < horizon) {
      const t = this.nextBellAt;
      if (this.style === 'musicbox') {
        // Two octaves above the chord sounding at t, up and down; now and then a note is left out, or a rest.
        const notes = this.chordAt(t);
        if (notes && Math.random() < 0.9) this.tone(notes[ARP_PATTERN[this.arp % ARP_PATTERN.length]] + 24, t, 0.035, 1.6, this.musicBus);
        this.arp++;
        this.nextBellAt += Math.random() < 0.1 ? ARP_STEP * 2 : ARP_STEP;
      } else {
        if (Math.random() < 0.8) this.tone(BELLS[Math.floor(Math.random() * BELLS.length)], t, 0.05, 3.5, this.musicBus);
        this.nextBellAt += 1.4 + Math.random() * 3;
      }
    }
  }

  chordAt(t) {
    let notes = null;
    for (const c of this.chordLog) if (c.t <= t) notes = c.notes;
    return notes;
  }

  playChord(notes, t) {
    this.chordLog.push({ t, notes });
    if (this.chordLog.length > 3) this.chordLog.shift();
    const end = t + CHORD_SECONDS + 4;
    for (const note of notes) {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.045, t + 3);
      env.gain.setValueAtTime(0.045, t + CHORD_SECONDS - 0.5);
      env.gain.linearRampToValueAtTime(0, end);
      env.connect(this.padFilter);
      for (const [type, cents] of [['triangle', -6], ['sine', 7]]) {
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = hz(note);
        osc.detune.value = cents;
        osc.connect(env);
        osc.start(t);
        osc.stop(end);
      }
    }
    const bass = this.ctx.createOscillator();
    bass.frequency.value = hz(notes[0] - 12);
    const bassEnv = this.ctx.createGain();
    bassEnv.gain.setValueAtTime(0, t);
    bassEnv.gain.linearRampToValueAtTime(0.09, t + 2.5);
    bassEnv.gain.linearRampToValueAtTime(0, end);
    bass.connect(bassEnv);
    bassEnv.connect(this.musicBus);
    bass.start(t);
    bass.stop(end);
  }

  // A soft bell: a sine plus a faint inharmonic partial, sent dry to `bus` and into the echoes.
  tone(note, t, level, decay, bus) {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const send = this.ctx.createGain();
    send.gain.value = 1;
    env.connect(send);
    send.connect(bus);
    // Echo only while that bus is audible, so muted music doesn't leak through the echoes.
    const echoSend = this.ctx.createGain();
    echoSend.gain.value = (bus === this.musicBus ? this.musicOn : this.soundsOn) ? 1 : 0;
    env.connect(echoSend);
    echoSend.connect(this.echo);
    for (const [ratio, gain] of [[1, 1], [2.76, 0.18]]) {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = hz(note) * ratio;
      const g = this.ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(env);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
  }
}
