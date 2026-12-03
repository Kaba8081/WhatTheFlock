export interface Series {
  values: ArrayLike<number>;
  /** seconds of each value */
  times: ArrayLike<number>;
  color: string;
}

export interface Marker {
  time: number;
  color: string;
}

const GRID = "rgba(255, 255, 255, 0.12)";
const LABEL = "rgba(255, 255, 255, 0.6)";

/** Draws lines over time, with a dashed line at y = 1 meaning an average sheep. */
export function drawLines(canvas: HTMLCanvasElement, series: Series[], markers: Marker[], maxTime: number): void {
  const ctx = prepare(canvas);
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const pad = { left: 30, right: 8, top: 8, bottom: 20 };
  let maxY = 2;
  for (const s of series) for (let i = 0; i < s.values.length; i++) maxY = Math.max(maxY, s.values[i]);
  maxY = Math.ceil(maxY);
  const x = (t: number) => pad.left + (t / maxTime) * (w - pad.left - pad.right);
  const y = (v: number) => h - pad.bottom - (v / maxY) * (h - pad.top - pad.bottom);

  ctx.font = "11px Fredoka, system-ui, sans-serif";
  ctx.fillStyle = LABEL;
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 1;
  for (let t = 0; t <= maxTime; t += 10) {
    ctx.beginPath();
    ctx.moveTo(x(t), pad.top);
    ctx.lineTo(x(t), h - pad.bottom);
    ctx.stroke();
    ctx.fillText(`${t}s`, x(t) - 8, h - 5);
  }
  ctx.fillText(`${maxY}x`, 2, pad.top + 8);
  ctx.fillText("1x", 8, y(1) + 4);
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.left, y(1));
  ctx.lineTo(w - pad.right, y(1));
  ctx.stroke();
  ctx.setLineDash([]);

  for (const m of markers) {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x(m.time), pad.top);
    ctx.lineTo(x(m.time), h - pad.bottom);
    ctx.stroke();
  }

  for (const s of series) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < s.values.length; i++) {
      if (i === 0) ctx.moveTo(x(s.times[i]), y(s.values[i]));
      else ctx.lineTo(x(s.times[i]), y(s.values[i]));
    }
    ctx.stroke();
  }
}

/** Square grid of values, blue for negative, red for positive, scaled to the largest change. */
export function drawHeatmap(canvas: HTMLCanvasElement, values: Float32Array, size: number): void {
  const ctx = prepare(canvas);
  const { width: w, height: h } = canvas.getBoundingClientRect();
  let maxAbs = 1e-9;
  for (const v of values) maxAbs = Math.max(maxAbs, Math.abs(v));
  const cw = w / size;
  const ch = h / size;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = values[r * size + c] / maxAbs;
      const a = Math.min(1, Math.abs(v));
      ctx.fillStyle = v >= 0 ? `rgba(255, 90, 70, ${a})` : `rgba(80, 160, 255, ${a})`;
      ctx.fillRect(c * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
    }
  }
}

/** Sizes the backing store to the css size so lines stay sharp on retina screens. */
function prepare(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}
