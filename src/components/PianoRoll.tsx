import { useEffect, useRef } from 'react'
import { GuitarMidiEngine, noteName } from '../lib/engine'

const LOW = 38 // D2
const HIGH = 86 // D6
const WINDOW_MS = 8000
const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]

export default function PianoRoll({ engine }: { engine: GuitarMidiEngine }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let w = 0
    let h = 0

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      w = rect.width
      h = rect.height
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const labelW = 34
    const nowX = () => w - 56

    const yFor = (m: number) => {
      const rows = HIGH - LOW + 1
      return h - ((m - LOW + 0.5) / rows) * h
    }
    const xFor = (t: number, now: number) => labelW + (nowX() - labelW) * (1 - (now - t) / WINDOW_MS)

    const draw = () => {
      const now = performance.now()
      ctx.clearRect(0, 0, w, h)
      const rows = HIGH - LOW + 1
      const rh = h / rows

      // rows
      for (let m = LOW; m <= HIGH; m++) {
        const black = [1, 3, 6, 8, 10].includes(m % 12)
        const y = yFor(m) - rh / 2
        ctx.fillStyle = black ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.0)'
        ctx.fillRect(labelW, y, w - labelW, rh)
        if (m % 12 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.12)'
          ctx.fillRect(labelW, y + rh - 0.5, w - labelW, 1)
          ctx.fillStyle = 'rgba(255,255,255,0.45)'
          ctx.font = '10px ui-monospace, monospace'
          ctx.textBaseline = 'middle'
          ctx.fillText(noteName(m), 4, yFor(m))
        }
      }
      // open strings
      ctx.setLineDash([2, 4])
      for (const m of OPEN_STRINGS) {
        ctx.strokeStyle = 'rgba(251,191,36,0.22)'
        ctx.beginPath()
        ctx.moveTo(labelW, yFor(m))
        ctx.lineTo(w, yFor(m))
        ctx.stroke()
        ctx.fillStyle = 'rgba(251,191,36,0.7)'
        ctx.font = '9px ui-monospace, monospace'
        ctx.fillText(noteName(m), w - 30, yFor(m) - 5)
      }
      ctx.setLineDash([])

      // time grid
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'
      for (let s = 0; s <= 8; s++) {
        const x = xFor(now - s * 1000, now)
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }

      // notes
      for (const n of engine.history) {
        const end = n.end ?? now
        if (now - end > WINDOW_MS) continue
        const x1 = Math.max(labelW, xFor(n.start, now))
        const x2 = xFor(end, now)
        const y = yFor(n.note) - rh / 2
        const a = 0.35 + (n.vel / 127) * 0.65
        const grad = ctx.createLinearGradient(x1, 0, x2, 0)
        grad.addColorStop(0, `rgba(251,146,60,${a})`)
        grad.addColorStop(1, `rgba(244,63,94,${a})`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.roundRect(x1, y + 0.5, Math.max(3, x2 - x1), Math.max(2, rh - 1), 2)
        ctx.fill()
        if (n.end === null) {
          ctx.strokeStyle = 'rgba(255,255,255,0.8)'
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }

      // raw pitch trace
      ctx.strokeStyle = 'rgba(56,189,248,0.9)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      let prevT = 0
      for (const p of engine.trace) {
        if (p.m < LOW - 1 || p.m > HIGH + 1) continue
        const x = xFor(p.t, now)
        const y = yFor(p.m)
        if (!prevT || p.t - prevT > 60) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
        prevT = p.t
      }
      ctx.stroke()
      ctx.lineWidth = 1

      // now line
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'
      ctx.beginPath()
      ctx.moveTo(nowX(), 0)
      ctx.lineTo(nowX(), h)
      ctx.stroke()

      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [engine])

  return <canvas ref={canvasRef} className="h-full w-full" />
}
