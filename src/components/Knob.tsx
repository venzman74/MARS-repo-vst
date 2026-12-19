import { useRef } from "react";

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  skew?: number; // JUCE-style skew factor (<1 = more resolution at low end)
  def: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  size?: number;
  color?: string;
}

const toNorm = (v: number, min: number, max: number, skew: number) =>
  Math.pow(Math.min(1, Math.max(0, (v - min) / (max - min))), skew);
const fromNorm = (n: number, min: number, max: number, skew: number) =>
  min + (max - min) * Math.pow(Math.min(1, Math.max(0, n)), 1 / skew);

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

export function Knob({ label, value, min, max, skew = 1, def, format, onChange, size = 64, color = "#22d3ee" }: KnobProps) {
  const drag = useRef<{ y: number; n: number } | null>(null);
  const n = toNorm(value, min, max, skew);
  const START = -135;
  const END = 135;
  const ang = START + (END - START) * n;
  const c = size / 2;
  const r = size / 2 - 6;

  const onDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, n };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const fine = e.shiftKey ? 0.15 : 1;
    const dn = ((drag.current.y - e.clientY) / 160) * fine;
    onChange(fromNorm(drag.current.n + dn, min, max, skew));
  };
  const onUp = () => {
    drag.current = null;
  };
  const [px, py] = polar(c, c, r - 8, ang);

  return (
    <div className="flex flex-col items-center select-none" style={{ width: size + 20 }}>
      <div className="text-[10px] font-semibold tracking-widest text-slate-400 mb-1">{label}</div>
      <svg
        width={size}
        height={size}
        className="cursor-ns-resize touch-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onDoubleClick={() => onChange(def)}
        onWheel={(e) => onChange(fromNorm(n - Math.sign(e.deltaY) * 0.03, min, max, skew))}
      >
        <path d={arc(c, c, r, START, END)} stroke="#262d49" strokeWidth={5} fill="none" strokeLinecap="round" />
        <path d={arc(c, c, r, START, Math.max(START + 0.01, ang))} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 4px ${color}88)` }} />
        <circle cx={c} cy={c} r={r - 7} fill="#0f1220" stroke="#2a3150" />
        <line x1={c} y1={c} x2={px} y2={py} stroke="#e2e8f0" strokeWidth={2.5} strokeLinecap="round" />
      </svg>
      <div className="text-[11px] font-mono text-slate-300 mt-1 tabular-nums">{format(value)}</div>
    </div>
  );
}
