export function soundscape() {
  let ctx,
    stream,
    noise,
    motor,
    level,
    enabled = false;
  function init() {
    ctx = new AudioContext();
    const b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    noise = source.buffer = b;
    source.loop = true;
    stream = ctx.createBiquadFilter();
    stream.type = 'lowpass';
    stream.frequency.value = 950;
    level = ctx.createGain();
    level.gain.value = 0.1;
    source.connect(stream).connect(level).connect(ctx.destination);
    source.start();
    motor = ctx.createOscillator();
    const hum = ctx.createGain();
    hum.gain.value = 0.008;
    motor.frequency.value = 103;
    motor.connect(hum).connect(ctx.destination);
    motor.start();
  }
  function note(from, to, delay, duration, gain) {
    if (!enabled) return;
    const osc = ctx.createOscillator(),
      env = ctx.createGain(),
      t = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }
  return {
    toggle() {
      if (!ctx) init();
      enabled = !enabled;
      if (enabled) ctx.resume();
      else ctx.suspend();
      return enabled;
    },
    pause(paused) {
      if (enabled) {
        if (paused) ctx.suspend();
        else ctx.resume();
      }
    },
    mix(woods, speed, wet) {
      if (!enabled) return;
      motor.frequency.setTargetAtTime(103 + 3.6 * speed, ctx.currentTime, 0.18);
      level.gain.setTargetAtTime(0.034 + wet * 0.027 + woods * 0.029 + wet * 0.006 * speed, ctx.currentTime, 0.15);
      stream.frequency.setTargetAtTime(
        840 + woods * 1650 + 180 * Math.sin(ctx.currentTime),
        ctx.currentTime,
        0.25,
      );
    },
    shutter() {
      if (!enabled) return;
      for (const delay of [0, 0.073]) {
        const src = ctx.createBufferSource(),
          filter = ctx.createBiquadFilter(),
          env = ctx.createGain();
        src.buffer = noise;
        const t = ctx.currentTime + delay;
        filter.type = 'bandpass';
        filter.frequency.value = delay ? 1360 : 2370;
        env.gain.setValueAtTime(0.24, t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
        src.connect(filter).connect(env).connect(ctx.destination);
        src.start(t, Math.random() * 3, 0.062);
      }
    },
    finale() {
      [523, 659, 784, 1046].forEach((hz, i) => note(hz, hz, i * 0.16, 1, 0.085));
    },
  };
}
