// EchoForge DSP – AudioWorklet port of the JUCE processor (vst/Source/PluginProcessor.cpp)

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; this.fc = -1; }
  set(type, fc, sr) {
    if (fc === this.fc) return;
    this.fc = fc;
    const q = 0.7071;
    const w = (2 * Math.PI * fc) / sr;
    const cos = Math.cos(w), sin = Math.sin(w);
    const alpha = sin / (2 * q);
    const a0 = 1 + alpha;
    if (type === 'hp') {
      this.b0 = ((1 + cos) / 2) / a0; this.b1 = -(1 + cos) / a0; this.b2 = this.b0;
    } else {
      this.b0 = ((1 - cos) / 2) / a0; this.b1 = (1 - cos) / a0; this.b2 = this.b0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }
  process(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

class Allpass {
  constructor(n) { this.buf = new Float32Array(Math.max(1, n)); this.i = 0; this.g = 0; }
  process(x) {
    const d = this.buf[this.i];
    const v = x - this.g * d;
    const y = d + this.g * v;
    this.buf[this.i] = v;
    if (++this.i >= this.buf.length) this.i = 0;
    return y;
  }
}

class EchoForge extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sr = sampleRate;
    this.size = Math.floor(sampleRate * 8) + 8;
    this.bufL = new Float32Array(this.size);
    this.bufR = new Float32Array(this.size);
    this.w = 0;

    this.p = {
      timeL: 375, timeR: 500, fb: 0.45, cross: 0, pingpong: false, freeze: false,
      lowcut: 80, highcut: 6000, drive: 0.2, modRate: 0.6, modDepth: 0,
      diffusion: 0, duck: 0, width: 1, mix: 0.35, out: 0, bypass: false,
    };
    this.s = { tl: 375 * sampleRate / 1000, tr: 500 * sampleRate / 1000, fb: 0.45, mix: 0.35, out: 1, z: 0 };

    this.hpL = new Biquad(); this.hpR = new Biquad();
    this.lpL = new Biquad(); this.lpR = new Biquad();
    this.ap = [
      new Allpass(Math.floor(sampleRate * 0.0053)), new Allpass(Math.floor(sampleRate * 0.0079)),
      new Allpass(Math.floor(sampleRate * 0.0061)), new Allpass(Math.floor(sampleRate * 0.0089)),
    ];
    this.lfo = 0; this.flut = 0; this.env = 0;
    this.meterCount = 0; this.peakIn = 0; this.peakOut = 0;

    this.port.onmessage = (e) => Object.assign(this.p, e.data);
  }

  read(buf, d) {
    const n = this.size;
    let rp = this.w - d;
    while (rp < 0) rp += n;
    const i1 = Math.floor(rp);
    const f = rp - i1;
    const y0 = buf[(i1 - 1 + n) % n], y1 = buf[i1 % n], y2 = buf[(i1 + 1) % n], y3 = buf[(i1 + 2) % n];
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * f + c2) * f + c1) * f + y1;
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const inp = inputs[0];
    const oL = out[0], oR = out[1] || out[0];
    const n = oL.length;
    const iL = inp && inp[0];
    const iR = inp && (inp[1] || inp[0]);
    const sr = this.sr;
    const p = this.p, s = this.s;

    const maxMs = 7500;
    const tlT = Math.min(maxMs, Math.max(1, p.timeL)) * sr / 1000;
    const trT = Math.min(maxMs, Math.max(1, p.timeR)) * sr / 1000;
    const fbT = p.freeze ? 1 : p.fb;
    const outT = Math.pow(10, p.out / 20);
    const zT = p.freeze ? 1 : 0;
    const cross = p.pingpong ? 1 : p.cross;
    const satGain = 1 + p.drive * 8;
    const modDepth = p.modDepth * 0.001 * sr;
    const apG = 0.7 * p.diffusion;
    for (const a of this.ap) a.g = apG;

    this.hpL.set('hp', p.lowcut, sr); this.hpR.set('hp', p.lowcut, sr);
    const hc = Math.min(p.highcut, sr * 0.45);
    this.lpL.set('lp', hc, sr); this.lpR.set('lp', hc, sr);

    const kT = 1 - Math.exp(-1 / (0.06 * sr));   // slow glide for time (tape-style)
    const kF = 1 - Math.exp(-1 / (0.02 * sr));
    const atk = Math.exp(-1 / (0.002 * sr));
    const rel = Math.exp(-1 / (0.2 * sr));
    const maxD = this.size - 4;
    const TWO_PI = Math.PI * 2;

    for (let i = 0; i < n; i++) {
      const inL = iL ? iL[i] : 0;
      const inR = iR ? iR[i] : 0;

      s.tl += (tlT - s.tl) * kT;
      s.tr += (trT - s.tr) * kT;
      s.fb += (fbT - s.fb) * kF;
      s.mix += (p.mix - s.mix) * kF;
      s.out += (outT - s.out) * kF;
      s.z += (zT - s.z) * kF;

      this.lfo += p.modRate / sr; if (this.lfo >= 1) this.lfo -= 1;
      this.flut += (p.modRate * 7.3) / sr; if (this.flut >= 1) this.flut -= 1;
      const modL = modDepth * (Math.sin(TWO_PI * this.lfo) + 0.15 * Math.sin(TWO_PI * this.flut));
      const modR = modDepth * (Math.sin(TWO_PI * (this.lfo + 0.25)) + 0.15 * Math.sin(TWO_PI * (this.flut + 0.4)));

      const wl = this.read(this.bufL, Math.min(maxD, Math.max(2, s.tl + modL)));
      const wr = this.read(this.bufR, Math.min(maxD, Math.max(2, s.tr + modR)));

      const lvl = Math.max(Math.abs(inL), Math.abs(inR));
      this.env = lvl > this.env ? atk * this.env + (1 - atk) * lvl : rel * this.env + (1 - rel) * lvl;

      let fL = wl * (1 - cross) + wr * cross;
      let fR = wr * (1 - cross) + wl * cross;
      const rawL = fL, rawR = fR;

      fL = this.lpL.process(this.hpL.process(fL));
      fR = this.lpR.process(this.hpR.process(fR));
      fL = Math.tanh(fL * satGain) / satGain;
      fR = Math.tanh(fR * satGain) / satGain;
      fL = this.ap[1].process(this.ap[0].process(fL));
      fR = this.ap[3].process(this.ap[2].process(fR));

      fL = fL * (1 - s.z) + rawL * s.z;
      fR = fR * (1 - s.z) + rawR * s.z;

      let sL = inL, sR = inR;
      if (p.pingpong) { sL = 0.5 * (inL + inR); sR = 0; }
      const inG = 1 - s.z;

      this.bufL[this.w] = sL * inG + fL * s.fb;
      this.bufR[this.w] = sR * inG + fR * s.fb;
      if (++this.w >= this.size) this.w = 0;

      const duckG = 1 - p.duck * Math.min(1, this.env * 3);
      let aL = wl * duckG, aR = wr * duckG;
      const mid = 0.5 * (aL + aR), side = 0.5 * (aL - aR) * p.width;
      aL = mid + side; aR = mid - side;

      const dryG = Math.cos(s.mix * Math.PI / 2);
      const wetG = Math.sin(s.mix * Math.PI / 2);
      oL[i] = (inL * dryG + aL * wetG) * s.out;
      if (out[1]) oR[i] = (inR * dryG + aR * wetG) * s.out;
    }
    return true;
  }
}

registerProcessor('echoforge', EchoForge);
