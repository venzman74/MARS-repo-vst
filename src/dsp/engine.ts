import workletSource from "./delayWorklet.js?raw";
import { DIVISIONS, type Params } from "./params";

export type SourceKind = "demo" | "file" | "mic";

const NOTES = [57, 60, 64, 69, 67, 64, 60, 62]; // A minor-ish arp
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class Engine {
  ctx: AudioContext;
  node!: AudioWorkletNode;
  analyser: AnalyserNode;
  analyserIn: AnalyserNode;
  inputBus: GainNode;
  master: GainNode;

  private demoTimer: number | null = null;
  private nextTime = 0;
  private stepIdx = 0;
  private bpm = 120;

  private fileSrc: AudioBufferSourceNode | null = null;
  private micSrc: MediaStreamAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  fileBuffer: AudioBuffer | null = null;

  private constructor() {
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    this.inputBus = this.ctx.createGain();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyserIn = this.ctx.createAnalyser();
    this.analyserIn.fftSize = 2048;
  }

  static async create() {
    const e = new Engine();
    const url = URL.createObjectURL(new Blob([workletSource], { type: "application/javascript" }));
    await e.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    e.node = new AudioWorkletNode(e.ctx, "echoforge", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: "explicit",
    });
    e.inputBus.connect(e.analyserIn);
    e.inputBus.connect(e.node);
    e.node.connect(e.master);
    e.master.connect(e.analyser);
    e.master.connect(e.ctx.destination);
    return e;
  }

  setParams(p: Params) {
    this.bpm = p.bpm;
    const beatMs = 60000 / p.bpm;
    const timeL = p.sync ? DIVISIONS[p.divL].beats * beatMs : p.timeL;
    const timeR = p.sync ? DIVISIONS[p.divR].beats * beatMs : p.timeR;
    this.node.port.postMessage({
      timeL,
      timeR,
      fb: p.fb,
      cross: p.cross,
      pingpong: p.pingpong,
      freeze: p.freeze,
      lowcut: p.lowcut,
      highcut: p.highcut,
      drive: p.drive,
      modRate: p.modRate,
      modDepth: p.modDepth,
      diffusion: p.diffusion,
      duck: p.duck,
      width: p.width,
      mix: p.mix,
      out: p.out,
    });
  }

  // ---------- sources
  async resume() {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  private pluck(time: number, midi: number, vel = 0.5, dur = 0.32) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = "sawtooth";
    o2.type = "square";
    o1.frequency.value = mtof(midi);
    o2.frequency.value = mtof(midi) * 1.004;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 4;
    f.frequency.setValueAtTime(4500, time);
    f.frequency.exponentialRampToValueAtTime(500, time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vel * 0.35, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    o1.connect(f);
    o2.connect(f);
    f.connect(g);
    g.connect(this.inputBus);
    o1.start(time);
    o2.start(time);
    o1.stop(time + dur + 0.05);
    o2.stop(time + dur + 0.05);
  }

  fireOne() {
    this.resume();
    this.pluck(this.ctx.currentTime + 0.01, 69, 0.9, 0.25);
  }

  startDemo() {
    this.stopSources();
    this.nextTime = this.ctx.currentTime + 0.08;
    this.stepIdx = 0;
    const tick = () => {
      const sixteenth = 60 / this.bpm / 4;
      while (this.nextTime < this.ctx.currentTime + 0.15) {
        const s = this.stepIdx % 16;
        // sparse pattern so the echoes have room to be heard
        const hit: Record<number, number> = { 0: 0, 3: 1, 6: 2, 8: 3, 12: 4, 14: 5 };
        if (s in hit) {
          const note = NOTES[(hit[s] + Math.floor(this.stepIdx / 16) * 2) % NOTES.length];
          this.pluck(this.nextTime, note, s === 0 ? 0.85 : 0.6, 0.18);
        }
        this.nextTime += sixteenth;
        this.stepIdx++;
      }
    };
    tick();
    this.demoTimer = window.setInterval(tick, 25);
  }

  async loadFile(file: File) {
    const arr = await file.arrayBuffer();
    this.fileBuffer = await this.ctx.decodeAudioData(arr);
  }

  startFile() {
    if (!this.fileBuffer) return;
    this.stopSources();
    const s = this.ctx.createBufferSource();
    s.buffer = this.fileBuffer;
    s.loop = true;
    s.connect(this.inputBus);
    s.start();
    this.fileSrc = s;
  }

  async startMic() {
    this.stopSources();
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.micSrc = this.ctx.createMediaStreamSource(this.micStream);
    this.micSrc.connect(this.inputBus);
  }

  stopSources() {
    if (this.demoTimer !== null) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
    try {
      this.fileSrc?.stop();
    } catch {
      /* already stopped */
    }
    this.fileSrc?.disconnect();
    this.fileSrc = null;
    this.micSrc?.disconnect();
    this.micSrc = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
  }

  dispose() {
    this.stopSources();
    this.ctx.close();
  }
}
