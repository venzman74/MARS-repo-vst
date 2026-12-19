export const DIVISIONS: { name: string; beats: number }[] = [
  { name: "1/32", beats: 0.125 },
  { name: "1/16T", beats: (0.25 * 2) / 3 },
  { name: "1/16", beats: 0.25 },
  { name: "1/16D", beats: 0.375 },
  { name: "1/8T", beats: (0.5 * 2) / 3 },
  { name: "1/8", beats: 0.5 },
  { name: "1/8D", beats: 0.75 },
  { name: "1/4T", beats: 2 / 3 },
  { name: "1/4", beats: 1 },
  { name: "1/4D", beats: 1.5 },
  { name: "1/2T", beats: 4 / 3 },
  { name: "1/2", beats: 2 },
  { name: "1/2D", beats: 3 },
  { name: "1/1", beats: 4 },
];

export interface Params {
  sync: boolean;
  bpm: number;
  divL: number;
  divR: number;
  timeL: number;
  timeR: number;
  pingpong: boolean;
  freeze: boolean;
  fb: number;
  cross: number;
  lowcut: number;
  highcut: number;
  drive: number;
  modRate: number;
  modDepth: number;
  diffusion: number;
  duck: number;
  width: number;
  mix: number;
  out: number;
}

export const DEFAULTS: Params = {
  sync: true,
  bpm: 120,
  divL: 6,
  divR: 8,
  timeL: 375,
  timeR: 500,
  pingpong: false,
  freeze: false,
  fb: 0.45,
  cross: 0,
  lowcut: 80,
  highcut: 6000,
  drive: 0.2,
  modRate: 0.6,
  modDepth: 0,
  diffusion: 0,
  duck: 0,
  width: 1,
  mix: 0.35,
  out: 0,
};

export interface Preset {
  name: string;
  desc: string;
  p: Partial<Params>;
}

export const PRESETS: Preset[] = [
  { name: "Init", desc: "Dotted-eighth / quarter stereo echo", p: {} },
  {
    name: "Slapback",
    desc: "Short single rockabilly slap",
    p: { sync: false, timeL: 95, timeR: 120, fb: 0.12, highcut: 4500, drive: 0.35, mix: 0.3, modDepth: 0.4 },
  },
  {
    name: "Ping-Pong Dub",
    desc: "Bouncing echoes, dark loop",
    p: { sync: true, divL: 8, divR: 8, pingpong: true, fb: 0.62, lowcut: 180, highcut: 3200, drive: 0.4, mix: 0.4, width: 1.4 },
  },
  {
    name: "Tape Echo",
    desc: "Wobbly, saturated tape repeats",
    p: { sync: false, timeL: 340, timeR: 340, fb: 0.58, highcut: 2800, lowcut: 120, drive: 0.65, modRate: 0.5, modDepth: 3.2, mix: 0.38 },
  },
  {
    name: "Ambient Wash",
    desc: "Long, diffused, drifting tails",
    p: { sync: true, divL: 11, divR: 12, fb: 0.78, cross: 0.4, diffusion: 0.85, highcut: 4200, lowcut: 200, modDepth: 5, modRate: 0.3, drive: 0.1, mix: 0.5, width: 1.6 },
  },
  {
    name: "Ducking Rhythm",
    desc: "Echoes duck under the dry signal",
    p: { sync: true, divL: 5, divR: 6, fb: 0.55, duck: 0.85, highcut: 7500, drive: 0.15, mix: 0.5 },
  },
  {
    name: "Lo-Fi Bounce",
    desc: "Crunchy narrow-band ping-pong",
    p: { sync: true, divL: 3, divR: 3, pingpong: true, fb: 0.7, lowcut: 400, highcut: 2200, drive: 0.9, modDepth: 6, modRate: 2.4, mix: 0.45 },
  },
  {
    name: "Space Echo",
    desc: "Triplet echoes with cross-feedback",
    p: { sync: true, divL: 7, divR: 4, cross: 0.55, fb: 0.66, diffusion: 0.35, highcut: 5000, drive: 0.3, modDepth: 1.6, mix: 0.42, width: 1.3 },
  },
];
