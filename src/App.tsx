import { useCallback, useEffect, useRef, useState } from "react";
import { Knob } from "./components/Knob";
import { Scope } from "./components/Scope";
import { Engine, type SourceKind } from "./dsp/engine";
import { DEFAULTS, DIVISIONS, PRESETS, type Params } from "./dsp/params";
import { FILES, downloadFile, downloadZip } from "./sources";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} kHz` : `${Math.round(v)} Hz`);

function Toggle({ label, on, onClick, color = "#22d3ee" }: { label: string; on: boolean; onClick: () => void; color?: string }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 rounded-lg border text-[11px] font-semibold tracking-widest transition cursor-pointer"
      style={{
        borderColor: on ? color : "rgba(255,255,255,0.08)",
        background: on ? `${color}1f` : "rgba(255,255,255,0.02)",
        color: on ? color : "#94a3b8",
        boxShadow: on ? `0 0 14px ${color}33` : "none",
      }}
    >
      <span className="w-2 h-2 rounded-full" style={{ background: on ? color : "#334155", boxShadow: on ? `0 0 8px ${color}` : "none" }} />
      {label}
    </button>
  );
}

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl bg-[#141826] border border-white/5 p-4 ${className}`}>
      <div className="text-[11px] font-bold tracking-[0.2em] text-violet-400 mb-3">{title}</div>
      {children}
    </div>
  );
}

const FEATURES = [
  ["Tempo sync or free time", "1 ms – 4 s free time, or 1/32 → 1/1 straight, triplet and dotted, set independently for left and right."],
  ["Ping-pong + cross-feedback", "Hard ping-pong mode, or blend the two channels' feedback continuously for wide, circular echoes."],
  ["Freeze", "Locks the buffer into an infinite loop and mutes the input. Great for drones and transitions."],
  ["In-loop filters", "Low-cut and high-cut sit inside the feedback path, so every repeat gets darker and thinner."],
  ["Tape drive", "A tanh saturator in the loop. It warms the repeats and keeps feedback from running away."],
  ["Wow & flutter", "Two LFOs modulate a Hermite-interpolated delay line for tape-style pitch wobble."],
  ["Diffusion", "Series allpass smearing turns discrete echoes into a soft wash."],
  ["Ducking", "An envelope follower pulls the wet signal down while you play and lets the tails bloom in the gaps."],
  ["Stereo width", "Mid/side control on the wet signal, from mono to extra-wide."],
  ["Click-free everything", "Time changes glide like a tape machine, and the other parameters are smoothed."],
] as const;

export default function App() {
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [preset, setPreset] = useState("Init");
  const [engine, setEngine] = useState<Engine | null>(null);
  const [running, setRunning] = useState(false);
  const [source, setSource] = useState<SourceKind>("demo");
  const [fileName, setFileName] = useState("");
  const [err, setErr] = useState("");
  const [fileIdx, setFileIdx] = useState(0);
  const [zipping, setZipping] = useState(false);
  const taps = useRef<number[]>([]);

  const set = useCallback(<K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v })), []);

  useEffect(() => {
    engine?.setParams(params);
  }, [engine, params]);

  useEffect(() => () => engine?.dispose(), [engine]);

  const activate = async (kind: SourceKind) => {
    setErr("");
    try {
      let e = engine;
      if (!e) {
        e = await Engine.create();
        e.setParams(params);
        setEngine(e);
      }
      await e.resume();
      if (kind === "demo") e.startDemo();
      if (kind === "file") {
        if (!e.fileBuffer) {
          setErr("Choose an audio file first.");
          return;
        }
        e.startFile();
      }
      if (kind === "mic") await e.startMic();
      setSource(kind);
      setRunning(true);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  };

  const stop = () => {
    engine?.stopSources();
    setRunning(false);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      let e = engine;
      if (!e) {
        e = await Engine.create();
        e.setParams(params);
        setEngine(e);
      }
      await e.loadFile(f);
      setFileName(f.name);
      setFileIdx((i) => i + 1);
      await activate("file");
    } catch {
      setErr("Could not decode that audio file.");
    }
  };

  const tap = () => {
    const now = performance.now();
    const t = taps.current;
    if (t.length && now - t[t.length - 1] > 2000) t.length = 0;
    t.push(now);
    if (t.length > 6) t.shift();
    if (t.length >= 2) {
      const avg = (t[t.length - 1] - t[0]) / (t.length - 1);
      set("bpm", Math.round(Math.min(240, Math.max(40, 60000 / avg))));
    }
  };

  const applyPreset = (name: string) => {
    const pr = PRESETS.find((p) => p.name === name)!;
    setPreset(name);
    setParams((cur) => ({ ...DEFAULTS, bpm: cur.bpm, ...pr.p }));
  };

  const [active, setActive] = useState(0);
  const file = FILES[active];

  const timeMs = (side: "L" | "R") =>
    params.sync ? DIVISIONS[side === "L" ? params.divL : params.divR].beats * (60000 / params.bpm) : side === "L" ? params.timeL : params.timeR;

  const Sel = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="bg-[#0f1220] border border-white/10 rounded-md text-sm text-slate-200 px-2 py-1.5 w-[88px] cursor-pointer"
    >
      {DIVISIONS.map((d, i) => (
        <option key={d.name} value={i}>
          {d.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="min-h-screen bg-[#080a12] text-slate-200 font-sans">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.08),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(167,139,250,0.07),transparent_50%)]" />
      <div className="relative max-w-5xl mx-auto px-5 py-10">
        {/* HERO */}
        <header className="mb-10">
          <div className="inline-flex items-center gap-2 text-[11px] tracking-[0.25em] text-cyan-400 font-semibold mb-3">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" /> VST3 · WINDOWS x64 · SONAR READY
          </div>
          <h1 className="text-5xl sm:text-6xl font-black tracking-tight bg-gradient-to-r from-cyan-300 via-sky-300 to-violet-400 bg-clip-text text-transparent">EchoForge Delay</h1>
          <p className="mt-4 text-slate-400 max-w-2xl text-lg">
            A stereo delay with everything on it: tempo sync, ping-pong, freeze, filtered and saturated feedback, tape wobble, diffusion and ducking. Try it below, then build the real VST3.
          </p>
        </header>

        {/* HONEST NOTE + GET IT */}
        <section className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5 mb-10">
          <h2 className="font-bold text-amber-300 mb-1">How you actually get the .vst3</h2>
          <p className="text-sm text-slate-300/90 mb-4">
            I can't compile a Windows <code className="text-amber-200">.vst3</code> binary here, because that needs the Windows toolchain. I've written the complete JUCE 8 / C++ plugin project, and a GitHub Actions workflow builds the <code className="text-amber-200">.vst3</code> on a Windows machine for you.
            The source hasn't been compiled yet. If the first build shows a compile error, send me the log and I'll fix it. The demo below runs the same algorithm in your browser.
          </p>
          <ol className="grid sm:grid-cols-3 gap-3 text-sm">
            {[
              ["1", "Download the source", "Get the zip, then unzip it."],
              ["2", "Push it to GitHub", "Make a free repo and upload the contents of the EchoForge folder. CMakeLists.txt must sit at the repo root."],
              ["3", "Download the build", "Open Actions → build → Artifacts → EchoForge-Delay-VST3-win64."],
            ].map(([n, t, d]) => (
              <li key={n} className="rounded-xl bg-black/25 border border-white/5 p-3">
                <div className="text-amber-300 font-bold">
                  {n}. {t}
                </div>
                <div className="text-slate-400 mt-1">{d}</div>
              </li>
            ))}
          </ol>
          <button
            onClick={async () => {
              setZipping(true);
              await downloadZip();
              setZipping(false);
            }}
            className="mt-4 px-5 py-2.5 rounded-lg bg-amber-400 text-black font-bold text-sm hover:bg-amber-300 transition cursor-pointer"
          >
            {zipping ? "Packing…" : "⬇ Download plugin source (.zip)"}
          </button>
        </section>

        {/* PLUGIN */}
        <section className="mb-12">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-xl font-bold">Live demo (Web Audio)</h2>
            <div className="flex items-center gap-2 text-sm">
              <label className="text-slate-400">Preset</label>
              <select
                value={preset}
                onChange={(e) => applyPreset(e.target.value)}
                className="bg-[#0f1220] border border-white/10 rounded-md px-2 py-1.5 cursor-pointer"
              >
                {PRESETS.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0b0d14] border border-white/10 p-4 shadow-[0_0_60px_rgba(34,211,238,0.06)]">
            {/* transport / source */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {!running ? (
                <button onClick={() => activate(source)} className="px-4 py-2 rounded-lg bg-cyan-400 text-black font-bold text-sm hover:bg-cyan-300 transition cursor-pointer">
                  ▶ Start audio
                </button>
              ) : (
                <button onClick={stop} className="px-4 py-2 rounded-lg bg-slate-700 text-white font-bold text-sm hover:bg-slate-600 transition cursor-pointer">
                  ■ Stop
                </button>
              )}
              <div className="flex rounded-lg overflow-hidden border border-white/10 text-xs font-semibold">
                {(["demo", "file", "mic"] as SourceKind[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => (k === "file" ? undefined : running ? activate(k) : setSource(k))}
                    className={`px-3 py-2 transition cursor-pointer ${source === k ? "bg-violet-500/25 text-violet-200" : "text-slate-400 hover:text-slate-200"} ${k === "file" ? "relative" : ""}`}
                  >
                    {k === "demo" ? "Demo synth" : k === "mic" ? "Microphone" : "Audio file"}
                    {k === "file" && (
                      <input
                        key={fileIdx}
                        type="file"
                        accept="audio/*"
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        onChange={(e) => onFile(e.target.files?.[0])}
                      />
                    )}
                  </button>
                ))}
              </div>
              <button onClick={() => (engine ? engine.fireOne() : activate("demo").then(() => undefined))} className="px-3 py-2 rounded-lg border border-white/10 text-xs font-semibold text-slate-300 hover:bg-white/5 transition cursor-pointer">
                ● Fire single note
              </button>
              {fileName && source === "file" && <span className="text-xs text-slate-500 truncate max-w-[180px]">{fileName}</span>}
              <span className="ml-auto text-[11px] text-slate-500">Use headphones with the mic.</span>
            </div>
            {err && <div className="text-sm text-rose-400 mb-3">{err}</div>}

            <Scope engine={engine} />
            <div className="flex gap-4 text-[10px] text-slate-500 mt-1 mb-4">
              <span><span className="inline-block w-2 h-2 rounded-sm bg-cyan-400 mr-1" />input</span>
              <span><span className="inline-block w-2 h-2 rounded-sm bg-violet-400 mr-1" />output</span>
            </div>

            {/* TIME */}
            <div className="grid lg:grid-cols-[1.4fr_1fr] gap-3 mb-3">
              <Panel title="TIME">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                  <div className="flex flex-col gap-2">
                    <Toggle label="TEMPO SYNC" on={params.sync} onClick={() => set("sync", !params.sync)} />
                    <Toggle label="PING-PONG" on={params.pingpong} onClick={() => set("pingpong", !params.pingpong)} color="#a78bfa" />
                    <Toggle label="FREEZE" on={params.freeze} onClick={() => set("freeze", !params.freeze)} color="#38bdf8" />
                  </div>
                  {(["L", "R"] as const).map((side) => (
                    <div key={side} className="flex flex-col items-center gap-2 min-w-[100px]">
                      {params.sync ? (
                        <>
                          <div className="text-[10px] font-semibold tracking-widest text-slate-400">TIME {side}</div>
                          <Sel value={side === "L" ? params.divL : params.divR} onChange={(n) => set(side === "L" ? "divL" : "divR", n)} />
                          <div className="text-[11px] font-mono text-slate-400">{Math.round(timeMs(side))} ms</div>
                        </>
                      ) : (
                        <Knob
                          label={`TIME ${side}`}
                          value={side === "L" ? params.timeL : params.timeR}
                          min={1}
                          max={4000}
                          skew={0.35}
                          def={side === "L" ? 375 : 500}
                          format={(v) => `${v.toFixed(0)} ms`}
                          onChange={(v) => set(side === "L" ? "timeL" : "timeR", v)}
                        />
                      )}
                    </div>
                  ))}
                  <div className="flex flex-col items-center gap-2">
                    <div className="text-[10px] font-semibold tracking-widest text-slate-400">HOST BPM</div>
                    <input
                      type="number"
                      min={40}
                      max={240}
                      value={params.bpm}
                      onChange={(e) => set("bpm", Math.min(240, Math.max(40, Number(e.target.value) || 120)))}
                      className="bg-[#0f1220] border border-white/10 rounded-md w-[78px] text-center py-1.5 font-mono"
                    />
                    <button onClick={tap} className="text-[11px] font-semibold tracking-widest px-3 py-1 rounded-md border border-white/10 hover:bg-white/5 cursor-pointer">
                      TAP
                    </button>
                  </div>
                </div>
              </Panel>

              <Panel title="FEEDBACK LOOP">
                <div className="flex flex-wrap justify-around gap-y-3">
                  <Knob label="FEEDBACK" value={params.fb} min={0} max={1} def={0.45} format={pct} onChange={(v) => set("fb", v)} size={60} />
                  <Knob label="CROSS" value={params.cross} min={0} max={1} def={0} format={pct} onChange={(v) => set("cross", v)} size={60} />
                </div>
              </Panel>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <Panel title="TONE IN THE LOOP">
                <div className="flex flex-wrap justify-around gap-y-3">
                  <Knob label="LOW CUT" value={params.lowcut} min={20} max={2000} skew={0.4} def={80} format={hz} onChange={(v) => set("lowcut", v)} size={60} />
                  <Knob label="HIGH CUT" value={params.highcut} min={500} max={20000} skew={0.4} def={6000} format={hz} onChange={(v) => set("highcut", v)} size={60} />
                  <Knob label="DRIVE" value={params.drive} min={0} max={1} def={0.2} format={pct} onChange={(v) => set("drive", v)} size={60} color="#fb923c" />
                </div>
              </Panel>
              <Panel title="MOTION & SPACE">
                <div className="flex flex-wrap justify-around gap-y-3">
                  <Knob label="WOW RATE" value={params.modRate} min={0.05} max={10} skew={0.5} def={0.6} format={(v) => `${v.toFixed(2)} Hz`} onChange={(v) => set("modRate", v)} size={60} color="#a78bfa" />
                  <Knob label="WOW DEPTH" value={params.modDepth} min={0} max={12} skew={0.6} def={0} format={(v) => `${v.toFixed(1)} ms`} onChange={(v) => set("modDepth", v)} size={60} color="#a78bfa" />
                  <Knob label="DIFFUSION" value={params.diffusion} min={0} max={1} def={0} format={pct} onChange={(v) => set("diffusion", v)} size={60} color="#a78bfa" />
                </div>
              </Panel>
              <Panel title="DYNAMICS & STEREO">
                <div className="flex flex-wrap justify-around gap-y-3">
                  <Knob label="DUCKING" value={params.duck} min={0} max={1} def={0} format={pct} onChange={(v) => set("duck", v)} size={60} color="#34d399" />
                  <Knob label="WIDTH" value={params.width} min={0} max={2} def={1} format={pct} onChange={(v) => set("width", v)} size={60} color="#34d399" />
                </div>
              </Panel>
              <Panel title="OUTPUT">
                <div className="flex flex-wrap justify-around gap-y-3">
                  <Knob label="MIX" value={params.mix} min={0} max={1} def={0.35} format={pct} onChange={(v) => set("mix", v)} size={60} color="#f472b6" />
                  <Knob label="OUTPUT" value={params.out} min={-24} max={12} def={0} format={(v) => `${v.toFixed(1)} dB`} onChange={(v) => set("out", v)} size={60} color="#f472b6" />
                </div>
              </Panel>
            </div>
            <p className="text-[11px] text-slate-500 mt-3">Drag knobs up and down, hold Shift for fine control, double-click to reset, or use the scroll wheel.</p>
          </div>
        </section>

        {/* FEATURES */}
        <section className="mb-12">
          <h2 className="text-xl font-bold mb-4">What's inside</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {FEATURES.map(([t, d]) => (
              <div key={t} className="rounded-xl bg-[#101423] border border-white/5 p-4">
                <div className="font-semibold text-cyan-300 text-sm mb-1">{t}</div>
                <div className="text-sm text-slate-400">{d}</div>
              </div>
            ))}
          </div>
        </section>

        {/* SONAR */}
        <section className="mb-12 rounded-2xl bg-[#101423] border border-white/5 p-5">
          <h2 className="text-xl font-bold mb-3">Installing in SONAR</h2>
          <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-300">
            <li>Unzip the Actions artifact. You'll get a folder called <code className="text-cyan-300">EchoForge Delay.vst3</code>.</li>
            <li>Copy that whole folder into <code className="text-cyan-300">C:\Program Files\Common Files\VST3\</code>.</li>
            <li>In SONAR go to <em>Edit → Preferences → Audio → Plug-ins → VST Settings</em>. Make sure that path is in the scan paths, then press <em>Scan</em>.</li>
            <li>Add it as an audio FX on a track or bus. The Tempo Sync option follows SONAR's project tempo.</li>
          </ol>
        </section>

        {/* SOURCE */}
        <section className="mb-10">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h2 className="text-xl font-bold">Plugin source (JUCE 8 / C++17)</h2>
            <button onClick={() => downloadFile(file)} className="text-xs font-semibold px-3 py-1.5 rounded-md border border-white/10 hover:bg-white/5 cursor-pointer">
              ⬇ Download {file.path.split("/").pop()}
            </button>
          </div>
          <div className="flex flex-wrap gap-1 mb-2">
            {FILES.map((f, i) => (
              <button
                key={f.path}
                onClick={() => setActive(i)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono transition cursor-pointer ${i === active ? "bg-cyan-400/15 text-cyan-300 border border-cyan-400/30" : "text-slate-400 border border-white/5 hover:text-slate-200"}`}
              >
                {f.path}
              </button>
            ))}
          </div>
          <pre className="rounded-xl bg-[#0a0c14] border border-white/5 p-4 text-[12px] leading-relaxed overflow-auto max-h-[520px] text-slate-300">
            <code>{file.content}</code>
          </pre>
        </section>

        <footer className="text-xs text-slate-600 text-center pb-6">EchoForge Delay · built with JUCE · the browser demo uses an AudioWorklet port of the same DSP</footer>
      </div>
    </div>
  );
}
