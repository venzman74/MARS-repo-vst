import { useEffect, useRef } from "react";
import type { Engine } from "../dsp/engine";

export function Scope({ engine }: { engine: Engine | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext("2d")!;
    let raf = 0;
    const W = cv.width;
    const H = cv.height;
    // scrolling history of peak levels
    const N = 240;
    const hin = new Float32Array(N);
    const hout = new Float32Array(N);
    let last = 0;
    const bufI = new Float32Array(1024);
    const bufO = new Float32Array(1024);

    const peak = (b: Float32Array) => {
      let m = 0;
      for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
      return m;
    };

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (engine && t - last > 33) {
        last = t;
        engine.analyserIn.getFloatTimeDomainData(bufI);
        engine.analyser.getFloatTimeDomainData(bufO);
        hin.copyWithin(0, 1);
        hout.copyWithin(0, 1);
        hin[N - 1] = peak(bufI);
        hout[N - 1] = peak(bufO);
      }
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#0b0e18";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "#1a2038";
      g.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.moveTo(0, (H / 4) * i);
        g.lineTo(W, (H / 4) * i);
        g.stroke();
      }
      const bars = (h: Float32Array, color: string) => {
        g.fillStyle = color;
        const bw = W / N;
        for (let i = 0; i < N; i++) {
          const v = Math.min(1, h[i] * 1.6);
          const bh = v * (H - 6);
          g.fillRect(i * bw, H - bh - 3, Math.max(1, bw - 0.6), bh);
        }
      };
      bars(hout, "rgba(167,139,250,0.75)");
      bars(hin, "rgba(34,211,238,0.95)");
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  return <canvas ref={ref} width={720} height={110} className="w-full h-[110px] rounded-lg border border-white/5" />;
}
