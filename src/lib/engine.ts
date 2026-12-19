import { WORKLET_NAME, workletCode } from './worklet'

export interface Settings {
  gateDb: number // note-on level threshold
  confirmFrames: number // frames a pitch must be stable before note-on
  minClarity: number // pitch confidence required
  releaseMs: number // how long the signal must stay under the gate to send note-off
  repick: number // onset ratio for re-triggering the same note
  velMode: 'dynamic' | 'fixed'
  fixedVel: number
  hotDb: number // level that maps to velocity 127
  transpose: number
  channel: number // 1-16
  bend: boolean
  bendRange: number // semitones
  synthOn: boolean
  synthWave: OscillatorType
  synthVol: number
}

export const defaultSettings: Settings = {
  gateDb: -48,
  confirmFrames: 4,
  minClarity: 0.9,
  releaseMs: 70,
  repick: 2.2,
  velMode: 'dynamic',
  fixedVel: 100,
  hotDb: -12,
  transpose: 0,
  channel: 1,
  bend: false,
  bendRange: 2,
  synthOn: true,
  synthWave: 'sawtooth',
  synthVol: 0.5,
}

export interface Live {
  running: boolean
  db: number
  freq: number
  clarity: number
  midiFloat: number
  note: number // currently held (detected) note, -1 if none
  gate: boolean
  voiced: boolean
  velocity: number
}

export interface NoteEvt {
  note: number
  vel: number
  start: number
  end: number | null
}

export interface TracePoint {
  t: number
  m: number
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const noteName = (n: number) => `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`
export const midiToFreq = (n: number) => 440 * Math.pow(2, (n - 69) / 12)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface PortInfo {
  id: string
  name: string
}

export class GuitarMidiEngine {
  settings: Settings = { ...defaultSettings }
  live: Live = {
    running: false,
    db: -100,
    freq: 0,
    clarity: 0,
    midiFloat: 0,
    note: -1,
    gate: false,
    voiced: false,
    velocity: 0,
  }
  history: NoteEvt[] = []
  trace: TracePoint[] = []

  onLog?: (msg: string) => void
  onPorts?: (ports: PortInfo[]) => void

  ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: AudioWorkletNode | null = null
  private mute: GainNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private master: GainNode | null = null

  private midiAccess: MIDIAccess | null = null
  private output: MIDIOutput | null = null

  hop = 256
  sr = 48000
  frameMs = 5.3
  latencyMs = 0

  // synth voice
  private osc: OscillatorNode | null = null
  private env: GainNode | null = null

  // tracking state
  private slow = 0
  private lastOnset = 0
  private force = false
  private forceT = 0
  private cand = -1
  private candCount = 0
  private peak = 0
  private releaseStart = 0
  private lostStart = 0
  private active = -1
  private sounding = -1
  private soundingCh = 0
  private lastBend = 8192
  private smBend = 0

  // ---------- MIDI ----------
  async initMidi(): Promise<string | null> {
    if (!navigator.requestMIDIAccess) return 'Web MIDI is not supported in this browser. Use Chrome, Edge or Opera.'
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false })
      this.midiAccess.onstatechange = () => this.emitPorts()
      this.emitPorts()
      return null
    } catch (e) {
      return 'MIDI access was blocked: ' + (e instanceof Error ? e.message : String(e))
    }
  }

  private emitPorts() {
    if (!this.midiAccess) return
    const ports: PortInfo[] = []
    this.midiAccess.outputs.forEach((o) => ports.push({ id: o.id, name: o.name || o.id }))
    if (this.output && !ports.find((p) => p.id === this.output!.id)) this.output = null
    this.onPorts?.(ports)
  }

  selectOutput(id: string) {
    this.allNotesOff()
    this.output = id && this.midiAccess ? this.midiAccess.outputs.get(id) || null : null
    this.log(this.output ? `MIDI out → ${this.output.name}` : 'MIDI out disconnected')
  }

  private send(bytes: number[]) {
    try {
      this.output?.send(bytes)
    } catch {
      /* port closed */
    }
  }

  sendTestNote() {
    const ch = this.settings.channel - 1
    this.send([0x90 | ch, 60, 100])
    this.synthStart(60, 100)
    this.log(`TEST  note on C4 ch${ch + 1}`)
    setTimeout(() => {
      this.send([0x80 | ch, 60, 0])
      this.synthStop()
      this.log(`TEST  note off C4`)
    }, 500)
  }

  private log(m: string) {
    this.onLog?.(m)
  }

  // ---------- Audio ----------
  async start(deviceId?: string): Promise<void> {
    if (this.live.running) return
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    })
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    await ctx.resume()
    const url = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    this.ctx = ctx
    this.stream = stream
    this.sr = ctx.sampleRate
    this.hop = this.sr > 72000 ? 512 : 256
    this.frameMs = (this.hop / this.sr) * 1000

    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, WORKLET_NAME, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] })
    const mute = ctx.createGain()
    mute.gain.value = 0 // input is never monitored directly (no feedback), only analysed
    source.connect(node)
    node.connect(mute)
    mute.connect(ctx.destination)
    node.port.onmessage = (e) => this.handle(e.data)

    const master = ctx.createGain()
    master.gain.value = 1
    master.connect(ctx.destination)

    this.source = source
    this.node = node
    this.mute = mute
    this.master = master
    this.live.running = true
    this.slow = 0
    this.log(`Audio started @ ${this.sr} Hz`)
  }

  async stop() {
    this.releaseNote()
    this.live.running = false
    this.node?.port.close()
    this.source?.disconnect()
    this.node?.disconnect()
    this.mute?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    await this.ctx?.close()
    this.ctx = this.stream = this.node = this.mute = this.source = this.master = null
    this.live.db = -100
    this.live.freq = 0
    this.live.note = -1
    this.live.gate = false
    this.live.voiced = false
    this.log('Audio stopped')
  }

  estimateLatency(): number {
    const span = (this.sr > 72000 ? 1536 : 768) + Math.floor(this.sr / 60)
    const analysis = (span / 2 / this.sr) * 1000
    const confirm = this.settings.confirmFrames * this.frameMs
    const base = this.ctx ? (this.ctx.baseLatency || 0) * 1000 : 0
    return analysis + confirm + base
  }

  // ---------- Tracking ----------
  private velocityFor(peak: number): number {
    const s = this.settings
    if (s.velMode === 'fixed') return s.fixedVel
    const db = 20 * Math.log10(peak + 1e-7)
    const lo = -50
    const t = clamp((db - lo) / (s.hotDb - lo), 0, 1)
    return clamp(Math.round(1 + 126 * Math.pow(t, 0.75)), 1, 127)
  }

  private handle(m: { t: number; f: number; c: number; r: number }) {
    const s = this.settings
    const now = performance.now()
    const r = m.r
    const db = 20 * Math.log10(r + 1e-7)
    const live = this.live

    // gate with hysteresis
    if (!live.gate && db > s.gateDb) live.gate = true
    else if (live.gate && db < s.gateDb - 6) live.gate = false
    const gate = live.gate

    // onset (pick attack) detection
    const thrLin = Math.pow(10, s.gateDb / 20)
    const onset = gate && r > this.slow * s.repick && r > thrLin * 1.5 && now - this.lastOnset > 90
    this.slow += (r - this.slow) * 0.08

    const voiced = gate && m.c >= s.minClarity && m.f >= 60 && m.f <= 1500
    const mf = voiced ? 69 + 12 * Math.log2(m.f / 440) : live.midiFloat

    live.db = db
    live.freq = voiced ? m.f : live.freq
    live.clarity = m.c
    live.voiced = voiced
    if (voiced) {
      live.midiFloat = mf
      this.trace.push({ t: now, m: mf })
    }
    while (this.trace.length && now - this.trace[0].t > 10000) this.trace.shift()

    if (onset) {
      this.cand = -1
      this.candCount = 0
      this.peak = r
      this.force = true
      this.forceT = now
      this.lastOnset = now
    }
    if (this.force && now - this.forceT > 250) this.force = false

    if (!gate) {
      this.cand = -1
      this.candCount = 0
      this.peak = 0
      this.force = false
      this.lostStart = 0
      if (this.active !== -1) {
        if (!this.releaseStart) this.releaseStart = now
        if (now - this.releaseStart >= s.releaseMs) this.releaseNote()
      }
      return
    }
    this.releaseStart = 0

    if (voiced) {
      this.lostStart = 0
      let n = Math.round(mf)
      if (s.bend && this.active !== -1 && !this.force && Math.abs(mf - this.active) <= s.bendRange) n = this.active

      if (n === this.cand) this.candCount++
      else {
        this.cand = n
        this.candCount = 1
        if (!onset) this.peak = r
      }
      this.peak = Math.max(this.peak, r)

      const isLegato = this.active !== -1 && n !== this.active && !this.force
      const need = isLegato ? s.confirmFrames + 2 : s.confirmFrames
      if (this.candCount >= need && (this.active === -1 || n !== this.active || this.force)) {
        if (this.active !== -1) this.releaseNote()
        this.triggerNote(n, this.velocityFor(this.peak))
        this.force = false
      }

      if (s.bend && this.active !== -1) this.updateBend(mf - this.active)
    } else {
      this.candCount = 0
      if (this.active !== -1) {
        if (!this.lostStart) this.lostStart = now
        if (now - this.lostStart > 350) this.releaseNote()
      }
    }
  }

  private updateBend(semis: number) {
    const s = this.settings
    this.smBend += (semis - this.smBend) * 0.35
    let v = Math.abs(this.smBend) < 0.12 ? 0 : this.smBend
    v = clamp(v / s.bendRange, -1, 1)
    const val = clamp(Math.round(8192 + v * 8191), 0, 16383)
    if (Math.abs(val - this.lastBend) >= 48) this.sendBend(val)
  }

  private sendBend(val: number) {
    this.lastBend = val
    this.send([0xe0 | this.soundingCh, val & 0x7f, (val >> 7) & 0x7f])
    if (this.osc) {
      const semis = ((val - 8192) / 8191) * this.settings.bendRange
      this.osc.detune.setTargetAtTime(semis * 100, this.ctx!.currentTime, 0.01)
    }
  }

  private triggerNote(n: number, vel: number) {
    const s = this.settings
    const out = clamp(n + s.transpose, 0, 127)
    const ch = s.channel - 1
    this.soundingCh = ch
    this.smBend = 0
    if (this.lastBend !== 8192) {
      this.lastBend = 8192
      this.send([0xe0 | ch, 0, 64])
    }
    this.send([0x90 | ch, out, vel])
    this.active = n
    this.sounding = out
    this.live.note = n
    this.live.velocity = vel
    this.synthStart(out, vel)
    this.history.push({ note: n, vel, start: performance.now(), end: null })
    if (this.history.length > 200) this.history.shift()
    this.log(`ON   ${noteName(out).padEnd(4)} vel ${vel}  ch${ch + 1}`)
  }

  private releaseNote() {
    if (this.active === -1) return
    this.send([0x80 | this.soundingCh, this.sounding, 0])
    this.synthStop()
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].end === null) {
        this.history[i].end = performance.now()
        break
      }
    }
    this.log(`OFF  ${noteName(this.sounding).padEnd(4)}`)
    this.active = -1
    this.sounding = -1
    this.live.note = -1
    this.releaseStart = 0
    this.lostStart = 0
  }

  allNotesOff() {
    this.releaseNote()
    for (let c = 0; c < 16; c++) this.send([0xb0 | c, 123, 0])
  }

  // ---------- Monitor synth ----------
  private synthStart(note: number, vel: number) {
    const s = this.settings
    if (!this.ctx || !this.master || !s.synthOn) return
    this.synthStop(true)
    const ctx = this.ctx
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 3200
    osc.type = s.synthWave
    osc.frequency.value = midiToFreq(note)
    const peak = (vel / 127) * 0.28 * s.synthVol
    env.gain.setValueAtTime(0, ctx.currentTime)
    env.gain.linearRampToValueAtTime(peak, ctx.currentTime + 0.006)
    osc.connect(lp).connect(env).connect(this.master)
    osc.start()
    this.osc = osc
    this.env = env
  }

  private synthStop(quick = false) {
    if (!this.osc || !this.env || !this.ctx) return
    const t = this.ctx.currentTime
    const rel = quick ? 0.008 : 0.07
    this.env.gain.cancelScheduledValues(t)
    this.env.gain.setValueAtTime(this.env.gain.value, t)
    this.env.gain.linearRampToValueAtTime(0, t + rel)
    this.osc.stop(t + rel + 0.02)
    this.osc = null
    this.env = null
  }
}
