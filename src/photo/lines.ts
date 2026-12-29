// From a photo of a page to its lines of print, for the two halves of PP-OCR: one marks
// where the print is, the other reads a line at a time. The arithmetic only: it's run in read-worker.ts.

/** A picture's dots, as a canvas gives them: red, green, blue and see-through, a byte each. */
export interface Dots {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A line of print in a photo: a gentle curve, as pages bend. All in the photo's dots. */
export interface Line {
  /** A spot on the curve, and which way the line runs from it, as a step of one dot. */
  x: number;
  y: number;
  way: [number, number];
  /** How far below that straight way the curve is, `t` dots along: bend[0] + bend[1] t + bend[2] t². */
  bend: [number, number, number];
  /** Where it starts and stops, in dots along. */
  from: number;
  to: number;
  tall: number;
}

/** The spot `along` dots along a line, and `down` dots below its middle. */
export function spot({ x, y, way: [a, b], bend }: Line, along: number, down = 0): [number, number] {
  const off = bend[0] + along * (bend[1] + along * bend[2]) + down;
  return [x + along * a - off * b, y + along * b + off * a];
}

/** The photo turned clockwise, by quarters. */
export function turned({ data, width, height }: Dots, quarters: 1 | 2): Dots {
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const to = new Uint32Array(from.length);
  if (quarters === 2) from.forEach((dot, i) => (to[to.length - 1 - i] = dot));
  else for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) to[x * height + height - 1 - y] = from[y * width + x];
  return { data: new Uint8ClampedArray(to.buffer), width: quarters === 1 ? height : width, height: quarters === 1 ? width : height };
}

/** Whether most of the print runs up and down the photo, so it was taken sideways. */
export function sideways(lines: Line[]): boolean {
  const steep = lines.filter(({ way: [across, down] }) => Math.abs(down) > Math.abs(across));
  return long(steep) > long(lines) / 2;
}
const long = (lines: Line[]) => lines.reduce((sum, { from, to }) => sum + to - from, 0);

/** Numbers for a model: blue, green and red one after the other, each a picture of its own. */
export interface Input {
  data: Float32Array;
  width: number;
  height: number;
}

/** The longest side of the photo the first half is shown, in dots, and what that has to be a multiple of. */
const LONGEST = 1536;
const STEP = 32;
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

/** The photo as the first half wants it: smaller, each dot the average of those it stands for. */
export function shrunk({ data, width, height }: Dots, longest = LONGEST): Input {
  const scale = Math.min(1, longest / Math.max(width, height));
  const [w, h] = [width, height].map((n) => Math.max(STEP, Math.round((n * scale) / STEP) * STEP));
  const out = new Float32Array(3 * w * h);
  for (let j = 0; j < h; j++) {
    const top = Math.floor((j * height) / h);
    const bottom = Math.max(top + 1, Math.floor(((j + 1) * height) / h));
    for (let i = 0; i < w; i++) {
      const left = Math.floor((i * width) / w);
      const right = Math.max(left + 1, Math.floor(((i + 1) * width) / w));
      const sum = [0, 0, 0];
      for (let y = top; y < bottom; y++) {
        for (let at = 4 * (y * width + left), end = 4 * (y * width + right); at < end; at += 4) {
          sum[0] += data[at + 2];
          sum[1] += data[at + 1];
          sum[2] += data[at];
        }
      }
      const n = 255 * (bottom - top) * (right - left);
      for (let c = 0; c < 3; c++) out[c * w * h + j * w + i] = (sum[c] / n - MEAN[c]) / SPREAD[c];
    }
  }
  return { data: out, width: w, height: h };
}

/** How sure the first half must be of a dot, and of a line. It marks only the middle of a line, which is then widened. */
const DOT_SURE = 0.2;
const LINE_SURE = 0.45;
const WIDER = 1.4;

/** The lines of print, from how sure the first half is of each dot in the smaller picture. */
export function linesIn(sure: Float32Array, small: { width: number; height: number }, photo: { width: number; height: number }): Line[] {
  const { width, height } = small;
  const [sx, sy] = [photo.width / width, photo.height / height];
  const seen = new Uint8Array(width * height);
  const patches: { xs: number[]; ys: number[]; way: [number, number]; long: number; tall: number }[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || sure[start] < DOT_SURE) continue;
    // Everything touching this dot, corners included.
    const patch = [start];
    seen[start] = 1;
    let total = 0;
    for (const at of patch) {
      total += sure[at];
      const [x, y] = [at % width, Math.floor(at / width)];
      for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(width - 1, x + 1); i++) {
          const next = j * width + i;
          if (seen[next] || sure[next] < DOT_SURE) continue;
          seen[next] = 1;
          patch.push(next);
        }
      }
    }
    if (patch.length < 12 || total / patch.length < LINE_SURE) continue;
    const xs = patch.map((at) => ((at % width) + 0.5) * sx);
    const ys = patch.map((at) => (Math.floor(at / width) + 0.5) * sy);
    const [mx, my] = [mean(xs), mean(ys)];
    let [xx, xy, yy] = [0, 0, 0];
    for (let i = 0; i < xs.length; i++) {
      const [dx, dy] = [xs[i] - mx, ys[i] - my];
      xx += dx * dx;
      xy += dx * dy;
      yy += dy * dy;
    }
    const angle = Math.atan2(2 * xy, xx - yy) / 2;
    const way: [number, number] = [Math.cos(angle), Math.sin(angle)]; // Never backwards: the angle is within a quarter turn.
    const along = xs.map((x, i) => (x - mx) * way[0] + (ys[i] - my) * way[1]);
    const long = largest(along) - smallest(along) + sx;
    patches.push({ xs, ys, way, long, tall: (patch.length * sx * sy) / long });
  }
  // A short patch, such as a page number, doesn't show which way it runs: it goes the way of the nearest long one.
  const sureWay = patches.filter((p) => p.long > 6 * p.tall);
  return patches.map((p) => {
    const [x, y] = [mean(p.xs), mean(p.ys)];
    const guide = sureWay.includes(p) ? p : sureWay.reduce<typeof p | undefined>((best, o) => (best && Math.abs(mean(best.ys) - y) <= Math.abs(mean(o.ys) - y) ? best : o), undefined);
    const way = guide?.way ?? [1, 0];
    const along = p.xs.map((px, i) => (px - x) * way[0] + (p.ys[i] - y) * way[1]);
    const down = p.xs.map((px, i) => (p.ys[i] - y) * way[0] - (px - x) * way[1]);
    const [first, last] = [smallest(along) - sx / 2, largest(along) + sx / 2];
    const tall = (p.xs.length * sx * sy) / (last - first);
    const wider = (WIDER * (last - first) * tall) / (2 * (last - first + tall));
    return { x, y, way, bend: guide === p ? curve(along, down) : [0, 0, 0], from: first - wider, to: last + wider, tall: tall + 2 * wider };
  });
}

const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length;
const smallest = (all: number[]) => all.reduce((a, b) => Math.min(a, b), Infinity);
const largest = (all: number[]) => all.reduce((a, b) => Math.max(a, b), -Infinity);

/** The gentlest curve through the middle of a patch: the least squares fit of c0 + c1 t + c2 t². */
function curve(along: number[], down: number[]): Line['bend'] {
  const unit = Math.max(1, ...[smallest(along), largest(along)].map(Math.abs)); // Kept near 1, so the sums stay exact.
  const s = [0, 0, 0, 0, 0];
  const d = [0, 0, 0];
  for (let i = 0; i < along.length; i++) {
    let power = 1;
    for (let k = 0; k < 5; k++) {
      s[k] += power;
      if (k < 3) d[k] += power * down[i];
      power *= along[i] / unit;
    }
  }
  const rows = [0, 1, 2].map((r) => [s[r], s[r + 1], s[r + 2], d[r]]);
  for (let r = 0; r < 3; r++) {
    for (let o = 0; o < 3; o++) {
      if (o === r) continue;
      const times = rows[o][r] / rows[r][r];
      for (let c = r; c < 4; c++) rows[o][c] -= times * rows[r][c];
    }
  }
  const [a, b, c] = rows.map((row, r) => row[3] / row[r]);
  return [a, b, c].every(Number.isFinite) ? [a, b / unit, c / unit ** 2] : [0, 0, 0];
}

/** How tall the second half wants a line, in dots. */
const TALL = 48;

/** One line cut out of the photo, made straight and level, as the second half wants it. */
export function cutOut({ data, width, height }: Dots, line: Line): Input {
  const scale = line.tall / TALL;
  const w = Math.max(TALL, Math.round((line.to - line.from) / scale));
  const out = new Float32Array(3 * w * TALL);
  // A dot that stands for several is their average.
  const each = Math.min(4, Math.max(1, Math.ceil(scale)));
  for (let j = 0; j < TALL; j++) {
    for (let i = 0; i < w; i++) {
      const sum = [0, 0, 0];
      for (let q = 0; q < each; q++) {
        for (let p = 0; p < each; p++) {
          const [px, py] = spot(line, line.from + (i + (p + 0.5) / each) * scale, (j + (q + 0.5) / each - TALL / 2) * scale);
          const x = Math.min(width - 1.001, Math.max(0, px - 0.5));
          const y = Math.min(height - 1.001, Math.max(0, py - 0.5));
          const [left, top] = [Math.floor(x), Math.floor(y)];
          const [fx, fy] = [x - left, y - top];
          const at = 4 * (top * width + left);
          for (let c = 0; c < 3; c++) {
            const a = at + 2 - c;
            const b = a + 4 * width;
            sum[c] += (data[a] * (1 - fx) + data[a + 4] * fx) * (1 - fy) + (data[b] * (1 - fx) + data[b + 4] * fx) * fy;
          }
        }
      }
      for (let c = 0; c < 3; c++) out[c * w * TALL + j * w + i] = sum[c] / (each * each * 127.5) - 1;
    }
  }
  return { data: out, width: w, height: TALL };
}
