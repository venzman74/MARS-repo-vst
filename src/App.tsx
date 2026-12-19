import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import PianoRoll from './components/PianoRoll'
import {
  GuitarMidiEngine,
  Live,
  PortInfo,
  Settings,
  defaultSettings,
  noteName,
} from './lib/engine'
import { cn } from './utils/cn'

/* ---------- small UI primitives ---------- */

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-white/10 bg-zinc-900/70 p-4', className)}>
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-400/90">{title}</h3>
      <div className="space-y-3.5">{children}</div>
    </section>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  hint,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  hint?: string
  onChange: (v: number) => void
}) {
  return (
    <label className="block">
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono text-amber-300">
          {Number.isInteger(step) ? value : value.toFixed(2)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-700 accent-amber-400"
      />
      {hint && <p className="mt-1 text-[11px] leading-snug text-zinc-500">{hint}</p>}
    </label>
  )
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className="flex w-full items-center justify-between text-xs text-zinc-300"
        aria-pressed={checked}
      >
        <span>{label}</span>
        <span className={cn('relative h-5 w-9 rounded-full transition', checked ? 'bg-amber-500' : 'bg-zinc-700')}>
          <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
        </span>
      </button>
      {hint && <p className="mt-1 text-[11px] leading-snug text-zinc-500">{hint}</p>}
    </div>
  )
}

const selectCls =
  'w-full rounded-md border border-white/10 bg-zinc-800 px-2 py-1.5 text-xs text-zinc-200 outline-none focus:border-amber-400/60'

/* ---------- App ---------- */

export default function App() {
  const engine = useMemo(() => new GuitarMidiEngine(), [])
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [live, setLive] = useState<Live>({ ...engine.live })
  const [latency, setLatency] = useState(0)
  const [ports, setPorts] = useState<PortInfo[]>([])
  const [portId, setPortId] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [midiError, setMidiError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [tab, setTab] = useState<'win' | 'mac' | 'daw' | 'native'>('win')
  const portIdRef = useRef(portId)
  portIdRef.current = portId

  const set = useCallback(<K extends keyof Settings>(k: K, v: Settings[K]) => {
    setSettings((s) => ({ ...s, [k]: v }))
  }, [])

  // push settings into the engine
  useEffect(() => {
    engine.settings = settings
  }, [engine, settings])

  // engine callbacks
  useEffect(() => {
    engine.onLog = (m) => setLog((l) => [m, ...l].slice(0, 40))
    engine.onPorts = (p) => {
      setPorts(p)
      if (!p.find((x) => x.id === portIdRef.current)) {
        const pref = p.find((x) => /loop|iac|virtual|bus|midi/i.test(x.name)) || p[0]
        const id = pref ? pref.id : ''
        setPortId(id)
        engine.selectOutput(id)
      }
    }
  }, [engine])

  // live readout at ~30 fps
  useEffect(() => {
    const id = setInterval(() => {
      setLive({ ...engine.live })
      setLatency(engine.estimateLatency())
    }, 33)
    return () => clearInterval(id)
  }, [engine])

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      setDevices(all.filter((d) => d.kind === 'audioinput'))
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    refreshDevices()
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices)
  }, [refreshDevices])

  const start = async (dev = deviceId) => {
    setBusy(true)
    setError(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Audio input is not available in this browser/context.')
      const merr = await engine.initMidi()
      setMidiError(merr)
      await engine.start(dev || undefined)
      await refreshDevices()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const stop = async () => {
    setBusy(true)
    await engine.stop()
    setBusy(false)
  }

  const changeDevice = async (id: string) => {
    setDeviceId(id)
    if (live.running) {
      await engine.stop()
      await start(id)
    }
  }

  useEffect(() => {
    return () => {
      engine.stop()
    }
  }, [engine])

  const connectMidi = async () => {
    const err = await engine.initMidi()
    setMidiError(err)
  }

  // derived display
  const shownNote = live.note !== -1 ? live.note : live.voiced ? Math.round(live.midiFloat) : -1
  const cents = live.voiced ? Math.round((live.midiFloat - Math.round(live.midiFloat)) * 100) : 0
  const outNote = live.note !== -1 ? Math.min(127, Math.max(0, live.note + settings.transpose)) : -1
  const meterPct = Math.min(100, Math.max(0, ((live.db + 70) / 70) * 100))
  const gatePct = ((settings.gateDb + 70) / 70) * 100
  const confirmMs = settings.confirmFrames * engine.frameMs

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-zinc-100 selection:bg-amber-400/30" style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}>
      {/* header */}
      <header className="border-b border-white/10 bg-gradient-to-b from-zinc-900 to-[#0b0b0e]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-amber-400 to-rose-500 text-xl shadow-lg shadow-amber-500/20">🎸</div>
            <div>
              <h1 className="text-lg font-bold leading-none tracking-tight">
                Fret<span className="text-amber-400">MIDI</span>
              </h1>
              <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-zinc-500">Real-time guitar → MIDI converter</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="hidden text-right sm:block">
              <div className="text-zinc-500">Est. latency</div>
              <div className="font-mono text-zinc-200">{live.running ? `≈ ${latency.toFixed(0)} ms` : '—'}</div>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5">
              <span className={cn('h-2 w-2 rounded-full', live.running ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-zinc-600')} />
              <span className="text-zinc-300">{live.running ? 'Listening' : 'Stopped'}</span>
            </div>
            <button
              disabled={busy}
              onClick={() => (live.running ? stop() : start())}
              className={cn(
                'rounded-lg px-5 py-2 text-sm font-semibold transition disabled:opacity-50',
                live.running ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700' : 'bg-amber-400 text-black hover:bg-amber-300',
              )}
            >
              {live.running ? 'Stop' : busy ? 'Starting…' : 'Start'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-6">
        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <strong className="font-semibold">Couldn’t start audio:</strong> {error}
            <div className="mt-1 text-xs text-rose-200/70">
              Allow microphone access for this page and make sure your audio interface is selected as the input.
            </div>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          {/* left column */}
          <div className="space-y-5">
            {/* readout */}
            <div className="grid gap-4 rounded-xl border border-white/10 bg-zinc-900/70 p-5 sm:grid-cols-[220px_1fr]">
              <div className="text-center">
                <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">Detected</div>
                <div
                  className={cn(
                    'my-1 font-mono text-7xl font-bold leading-none tracking-tight transition-colors',
                    live.note !== -1 ? 'text-amber-400' : shownNote !== -1 ? 'text-zinc-400' : 'text-zinc-700',
                  )}
                >
                  {shownNote !== -1 ? noteName(shownNote).replace(/-?\d+$/, '') : '--'}
                  <span className="ml-1 align-top text-2xl text-zinc-500">{shownNote !== -1 ? noteName(shownNote).match(/-?\d+$/)?.[0] : ''}</span>
                </div>
                <div className="font-mono text-xs text-zinc-400">{live.voiced ? `${live.freq.toFixed(1)} Hz` : '— Hz'}</div>

                {/* cents */}
                <div className="relative mx-auto mt-3 h-2 w-full rounded-full bg-zinc-800">
                  <div className="absolute left-1/2 top-[-3px] h-3.5 w-px bg-zinc-500" />
                  <div
                    className={cn('absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full transition-[left]', Math.abs(cents) < 8 ? 'bg-emerald-400' : 'bg-amber-400')}
                    style={{ left: `${50 + (cents / 50) * 50}%`, opacity: live.voiced ? 1 : 0.15 }}
                  />
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-500">{live.voiced ? `${cents > 0 ? '+' : ''}${cents} cents` : 'tuner'}</div>
              </div>

              <div className="space-y-4">
                {/* level meter */}
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-zinc-500">
                    <span>INPUT LEVEL</span>
                    <span className="font-mono">{live.db > -99 ? `${live.db.toFixed(0)} dB` : '-∞'}</span>
                  </div>
                  <div className="relative h-3 overflow-hidden rounded bg-zinc-800">
                    <div
                      className="h-full rounded bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500"
                      style={{ width: `${meterPct}%`, transition: 'width 40ms linear' }}
                    />
                    <div className="absolute top-0 h-full w-0.5 bg-white" style={{ left: `${gatePct}%` }} title="Gate threshold" />
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-500">
                    White line = gate threshold. Notes only trigger when your signal is above it.
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <Stat label="MIDI out" value={outNote !== -1 ? `${outNote} · ${noteName(outNote)}` : '—'} active={outNote !== -1} />
                  <Stat label="Velocity" value={live.note !== -1 ? String(live.velocity) : '—'} active={live.note !== -1} />
                  <Stat label="Confidence" value={live.running ? `${Math.round(Math.max(0, live.clarity) * 100)}%` : '—'} active={live.voiced} />
                </div>
              </div>
            </div>

            {/* roll */}
            <div className="overflow-hidden rounded-xl border border-white/10 bg-zinc-950">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[11px] uppercase tracking-[0.18em] text-zinc-500">
                <span>Live note view</span>
                <span className="flex items-center gap-3 normal-case tracking-normal">
                  <span className="flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-sky-400" /> raw pitch</span>
                  <span className="flex items-center gap-1"><i className="inline-block h-2 w-4 rounded-sm bg-gradient-to-r from-orange-400 to-rose-500" /> MIDI notes</span>
                  <span className="flex items-center gap-1"><i className="inline-block h-0 w-4 border-t border-dashed border-amber-400/70" /> open strings</span>
                </span>
              </div>
              <div className="h-[340px]">
                <PianoRoll engine={engine} />
              </div>
            </div>

            {/* log */}
            <Panel title="MIDI monitor">
              <div className="h-40 overflow-y-auto rounded-md bg-black/40 p-3 font-mono text-[11px] leading-5 text-zinc-400">
                {log.length === 0 && <div className="text-zinc-600">Press Start and play a note…</div>}
                {log.map((l, i) => (
                  <div key={i} className={cn(l.startsWith('ON') || l.startsWith('TEST  note on') ? 'text-emerald-300' : l.startsWith('OFF') ? 'text-zinc-500' : 'text-sky-300')}>
                    {l}
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* right column - settings */}
          <div className="space-y-5">
            <Panel title="Input">
              <div>
                <div className="mb-1 text-xs text-zinc-300">Audio interface input</div>
                <select className={selectCls} value={deviceId} onChange={(e) => changeDevice(e.target.value)}>
                  <option value="">System default</option>
                  {devices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Input ${i + 1}`}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-zinc-500">Plug your guitar into an interface’s instrument/Hi-Z input. Echo-cancel, noise suppression &amp; AGC are disabled for you.</p>
              </div>
              <Slider label="Gate threshold" value={settings.gateDb} min={-65} max={-20} unit=" dB" onChange={(v) => set('gateDb', v)} hint="Raise if noise or hum triggers notes; lower if soft notes are missed." />
            </Panel>

            <Panel title="MIDI output">
              <div>
                <div className="mb-1 text-xs text-zinc-300">Port</div>
                <select
                  className={selectCls}
                  value={portId}
                  onChange={(e) => {
                    setPortId(e.target.value)
                    engine.selectOutput(e.target.value)
                  }}
                >
                  <option value="">None (internal synth only)</option>
                  {ports.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {midiError && <p className="mt-1 text-[11px] text-rose-300">{midiError}</p>}
                {!midiError && ports.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-300/80">
                    No MIDI ports found. Create a virtual port (see setup guide below), then{' '}
                    <button className="underline" onClick={connectMidi}>rescan</button>.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 text-xs text-zinc-300">Channel</div>
                  <select className={selectCls} value={settings.channel} onChange={(e) => set('channel', parseInt(e.target.value))}>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i} value={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button onClick={() => engine.sendTestNote()} className="w-full rounded-md border border-white/10 bg-zinc-800 px-2 py-1.5 text-xs hover:bg-zinc-700">
                    Send test note
                  </button>
                </div>
              </div>
              <Slider label="Transpose" value={settings.transpose} min={-24} max={24} unit=" st" onChange={(v) => set('transpose', v)} hint="Guitar sounds an octave below written pitch; try +12 for piano/synth leads." />
            </Panel>

            <Panel title="Tracking">
              <Slider label="Note confirmation" value={settings.confirmFrames} min={2} max={10} unit={` fr (~${confirmMs.toFixed(0)} ms)`} onChange={(v) => set('confirmFrames', v)} hint="Lower = faster response, higher = fewer wrong/octave-jump notes." />
              <Slider label="Pitch confidence" value={settings.minClarity} min={0.75} max={0.98} step={0.01} onChange={(v) => set('minClarity', v)} hint="Higher = stricter. Raise for noisy/distorted-sounding input." />
              <Slider label="Re-pick sensitivity" value={settings.repick} min={1.3} max={4} step={0.1} onChange={(v) => set('repick', v)} hint="Level jump that counts as a new pick attack (repeated same note). Lower = more sensitive." />
              <Slider label="Release time" value={settings.releaseMs} min={10} max={400} step={5} unit=" ms" onChange={(v) => set('releaseMs', v)} hint="How quickly notes end when you mute or the string decays." />
            </Panel>

            <Panel title="Dynamics & bend">
              <div className="flex gap-2 text-xs">
                {(['dynamic', 'fixed'] as const).map((m) => (
                  <button key={m} onClick={() => set('velMode', m)} className={cn('flex-1 rounded-md border px-2 py-1.5 capitalize', settings.velMode === m ? 'border-amber-400 bg-amber-400/10 text-amber-300' : 'border-white/10 bg-zinc-800 text-zinc-400')}>
                    {m} velocity
                  </button>
                ))}
              </div>
              {settings.velMode === 'dynamic' ? (
                <Slider label="Hard-pick level (vel 127)" value={settings.hotDb} min={-30} max={0} unit=" dB" onChange={(v) => set('hotDb', v)} hint="Lower this if your velocity never gets high." />
              ) : (
                <Slider label="Fixed velocity" value={settings.fixedVel} min={1} max={127} onChange={(v) => set('fixedVel', v)} />
              )}
              <Toggle label="Pitch-bend tracking" checked={settings.bend} onChange={(v) => set('bend', v)} hint="Sends MIDI pitch bend for string bends/vibrato/slides. Set your synth’s bend range to match. Hammer-ons inside the range become bends." />
              {settings.bend && <Slider label="Bend range" value={settings.bendRange} min={1} max={12} unit=" st" onChange={(v) => set('bendRange', v)} />}
            </Panel>

            <Panel title="Monitor synth (built-in)">
              <Toggle label="Play built-in synth" checked={settings.synthOn} onChange={(v) => set('synthOn', v)} hint="Quick way to hear tracking without a DAW. Turn off when your VST is making the sound." />
              {settings.synthOn && (
                <>
                  <div>
                    <div className="mb-1 text-xs text-zinc-300">Waveform</div>
                    <select className={selectCls} value={settings.synthWave} onChange={(e) => set('synthWave', e.target.value as OscillatorType)}>
                      <option value="sawtooth">Saw</option>
                      <option value="square">Square</option>
                      <option value="triangle">Triangle</option>
                      <option value="sine">Sine</option>
                    </select>
                  </div>
                  <Slider label="Volume" value={settings.synthVol} min={0} max={1} step={0.05} onChange={(v) => set('synthVol', v)} />
                </>
              )}
            </Panel>
          </div>
        </div>

        {/* setup guide */}
        <section className="rounded-xl border border-white/10 bg-zinc-900/70 p-5">
          <h2 className="text-base font-semibold">Connect to your DAW &amp; VST instruments</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Browsers can’t load as VST plugins, so FretMIDI sends MIDI over a <em>virtual MIDI cable</em> that your DAW reads like a keyboard. Use Chrome, Edge or Opera.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {([['win', 'Windows'], ['mac', 'macOS'], ['daw', 'In your DAW'], ['native', 'Real VST3/AU plugin']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={cn('rounded-full border px-3 py-1.5', tab === k ? 'border-amber-400 bg-amber-400/10 text-amber-300' : 'border-white/10 text-zinc-400 hover:text-zinc-200')}>
                {l}
              </button>
            ))}
          </div>
          <div className="mt-4 text-sm leading-relaxed text-zinc-300">
            {tab === 'win' && (
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Install the free <b>loopMIDI</b> (Tobias Erichsen) and create a port, e.g. “FretMIDI”.</li>
                <li>Open this page in Chrome/Edge, click <b>Start</b>, and allow mic + MIDI access.</li>
                <li>Pick the <b>FretMIDI</b> port under “MIDI output”, then hit <b>Send test note</b>.</li>
                <li>Use an ASIO-capable interface if you can; Chrome uses WASAPI/Windows audio, which may add latency.</li>
              </ol>
            )}
            {tab === 'mac' && (
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Open <b>Audio MIDI Setup → Window → Show MIDI Studio</b>, double-click <b>IAC Driver</b> and tick “Device is online”.</li>
                <li>Open this page in Chrome/Edge, click <b>Start</b>, allow mic + MIDI.</li>
                <li>Choose <b>IAC Driver Bus 1</b> under “MIDI output”. Core Audio gives very low latency.</li>
              </ol>
            )}
            {tab === 'daw' && (
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Create a <b>MIDI/instrument track</b> and load any VST (piano, synth, strings…).</li>
                <li>Set the track’s MIDI input to the virtual port (loopMIDI / IAC) and <b>arm / monitor</b> it.</li>
                <li>Turn <b>off</b> the built-in monitor synth here so you only hear the VST.</li>
                <li>Play. If your synth has a pitch-bend range, match it to the “Bend range” setting.</li>
              </ol>
            )}
            {tab === 'native' && (
              <div className="space-y-2">
                <p>
                  A true plugin that loads inside the DAW is compiled C++ (VST3/AU/AAX), typically built with <b>JUCE</b>. The detection in this app is the
                  <b> McLeod Pitch Method</b> (see <code className="rounded bg-black/40 px-1">src/lib/worklet.ts</code>) and the note logic is in
                  <code className="rounded bg-black/40 px-1">src/lib/engine.ts</code> — both port directly to a JUCE <i>MIDI-effect/synth plugin</i>:
                </p>
                <ul className="list-disc space-y-1 pl-5 text-zinc-400">
                  <li>Take audio in <code>processBlock()</code>, fill a ring buffer, run MPM every 256 samples.</li>
                  <li>Run the gate / onset / confirmation state machine, then write <code>juce::MidiMessage::noteOn/noteOff/pitchWheel</code> into the <code>MidiBuffer</code>.</li>
                  <li>Mark the plugin as <code>IS_MIDI_EFFECT</code> or <code>NEEDS_MIDI_OUTPUT</code> (VST3/AU support varies by DAW; Reaper, Bitwig, Logic and Cubase handle it well).</li>
                </ul>
              </div>
            )}
          </div>
          <div className="mt-5 grid gap-3 border-t border-white/10 pt-4 text-xs text-zinc-400 sm:grid-cols-3">
            <div><b className="text-zinc-200">Tips for best tracking</b><br />Play single notes cleanly with a clean tone; guitar-to-MIDI is monophonic here. Mute unused strings.</div>
            <div><b className="text-zinc-200">Low-latency</b><br />Lower “Note confirmation”. The low E string inherently needs ~12 ms per cycle to detect, so bass notes always lag a bit more.</div>
            <div><b className="text-zinc-200">Wrong notes?</b><br />Raise confidence or confirmation, and raise the gate above your noise floor. Roll off the tone knob for cleaner detection.</div>
          </div>
        </section>
      </main>
    </div>
  )
}

function Stat({ label, value, active }: { label: string; value: string; active: boolean }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/30 px-2 py-2.5">
      <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</div>
      <div className={cn('mt-1 font-mono text-sm', active ? 'text-amber-300' : 'text-zinc-600')}>{value}</div>
    </div>
  )
}
