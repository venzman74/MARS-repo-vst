// AudioWorklet source (kept as a string so it can be loaded from a Blob URL
// and still work in a single-file build).
//
// Algorithm: McLeod Pitch Method (normalised square difference function).
// Runs on the audio thread, one analysis every `hop` samples.
export const WORKLET_NAME = 'guitar-pitch-processor'

export const workletCode = /* js */ `
class GuitarPitchProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.N = 4096
    this.mask = this.N - 1
    this.buf = new Float32Array(this.N)
    this.x = new Float32Array(this.N)
    this.nsdf = new Float32Array(this.N)
    this.w = 0
    this.count = 0
    this.hop = sampleRate > 72000 ? 512 : 256
    this.W = sampleRate > 72000 ? 1536 : 768
    this.maxTau = Math.min(Math.floor(sampleRate / 60), this.N - this.W - 2)
    this.span = this.W + this.maxTau
    this.k = 0.9
  }

  analyse() {
    const { W, maxTau, span, x, buf, mask, nsdf } = this
    let start = this.w - span
    for (let i = 0; i < span; i++) x[i] = buf[(start + i) & mask]

    // RMS of the most recent hop-sized chunk (fast level tracking)
    let sq = 0
    const rl = this.hop
    for (let i = span - rl; i < span; i++) sq += x[i] * x[i]
    const rms = Math.sqrt(sq / rl)

    if (rms < 0.002) {
      this.port.postMessage({ t: currentTime, f: 0, c: 0, r: rms })
      return
    }

    // m(tau) = A + B(tau)
    let A = 0
    for (let j = 0; j < W; j++) A += x[j] * x[j]
    let B = A // B(0)
    for (let tau = 0; tau <= maxTau; tau++) {
      if (tau > 0) {
        const out = x[tau - 1]
        const inn = x[tau + W - 1]
        B += inn * inn - out * out
      }
      let r = 0
      for (let j = 0; j < W; j++) r += x[j] * x[j + tau]
      const m = A + B
      nsdf[tau] = m > 1e-9 ? (2 * r) / m : 0
    }

    // peak picking
    let pos = 1
    while (pos < maxTau - 1 && nsdf[pos] > 0) pos++
    while (pos < maxTau - 1 && nsdf[pos] <= 0) pos++

    const peaks = []
    let curMax = -1
    let curIdx = -1
    for (; pos < maxTau - 1; pos++) {
      const v = nsdf[pos]
      if (v > 0) {
        if (v > nsdf[pos - 1] && v >= nsdf[pos + 1] && v > curMax) {
          curMax = v
          curIdx = pos
        }
      } else if (curIdx >= 0) {
        peaks.push(curIdx)
        curMax = -1
        curIdx = -1
      }
    }
    if (curIdx >= 0) peaks.push(curIdx)

    if (peaks.length === 0) {
      this.port.postMessage({ t: currentTime, f: 0, c: 0, r: rms })
      return
    }

    let hi = 0
    for (const p of peaks) if (nsdf[p] > hi) hi = nsdf[p]
    const thr = this.k * hi
    let chosen = peaks[0]
    for (const p of peaks) {
      if (nsdf[p] >= thr) { chosen = p; break }
    }

    // parabolic interpolation
    const a = nsdf[chosen - 1], b = nsdf[chosen], c = nsdf[chosen + 1]
    const denom = a - 2 * b + c
    let delta = 0
    let clarity = b
    if (Math.abs(denom) > 1e-12) {
      delta = (0.5 * (a - c)) / denom
      clarity = b - 0.25 * (a - c) * delta
    }
    const f = sampleRate / (chosen + delta)
    this.port.postMessage({ t: currentTime, f, c: clarity, r: rms })
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (!ch) return true
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.w] = ch[i]
      this.w = (this.w + 1) & this.mask
      if (++this.count >= this.hop) {
        this.count = 0
        this.analyse()
      }
    }
    return true
  }
}
registerProcessor('${WORKLET_NAME}', GuitarPitchProcessor)
`
