import { describe, expect, it } from 'vitest';
import { cutOut, linesIn, shrunk, sideways, turned, type Dots, type Line } from './lines';
import { pageIn, type Model } from './reading';
import { asPage, characters, likely, said } from './words';

/** A white photo with a black bar for each line of print: where it starts and stops, how high its middle is, and how it bends. */
function photoOf(width: number, height: number, bars: { from: number; to: number; y: (x: number) => number; tall?: number }[]): Dots {
  const data = new Uint8ClampedArray(4 * width * height).fill(255);
  for (const { from, to, y, tall = 10 } of bars)
    for (let x = from; x < to; x++) for (let j = -tall / 2; j < tall / 2; j++) data.fill(0, 4 * (Math.round(y(x) + j) * width + x), 4 * (Math.round(y(x) + j) * width + x) + 3);
  return { data, width, height };
}
/** Sure of every dark dot. */
const dark = ({ data, width, height }: ReturnType<typeof shrunk>) => Float32Array.from({ length: width * height }, (_, i) => (data[i] < 0 ? 0.9 : 0));
const find = (photo: Dots) => {
  const small = shrunk(photo);
  return linesIn(dark(small), small, photo);
};

describe('lines of print', () => {
  it('are found where they are, however they lean and bend', () => {
    const lines = find(photoOf(640, 320, [{ from: 40, to: 600, y: (x) => 60 + x / 20 }, { from: 40, to: 600, y: (x) => 200 + (x - 320) ** 2 / 4000 }]));
    expect(lines).toHaveLength(2);
    const [leaning, bent] = lines;
    expect(leaning.way[1] / leaning.way[0]).toBeCloseTo(1 / 20, 2);
    expect(leaning.bend[2]).toBeCloseTo(0, 4);
    expect(bent.bend[2]).toBeCloseTo(1 / 4000, 4);
    // Widened a little all round, as only the middle of a line is marked.
    expect(leaning.tall).toBeGreaterThan(18);
    expect(leaning.to - leaning.from).toBeGreaterThan(570);
  });

  it('are cut out straight', () => {
    const photo = photoOf(640, 320, [{ from: 40, to: 600, y: (x) => 200 + (x - 320) ** 2 / 4000 }]);
    const { data, width, height } = cutOut(photo, find(photo)[0]);
    expect(height).toBe(48);
    const at = (x: number, y: number) => data[y * width + Math.round(x * width)];
    for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      expect(at(x, 24)).toBeLessThan(-0.9);
      expect([at(x, 1), at(x, 46)].every((dot) => dot > 0.9)).toBe(true);
    }
  });

  it('can be turned with the photo', () => {
    const photo = photoOf(4, 2, []);
    photo.data.set([1, 2, 3, 4], 0);
    const quarter = turned(photo, 1);
    expect([quarter.width, quarter.height, quarter.data.indexOf(1)]).toEqual([2, 4, 4]);
    expect(turned(photo, 2).data.indexOf(1)).toBe(4 * 7);
    const page = photoOf(640, 320, [{ from: 40, to: 600, y: () => 60 }, { from: 40, to: 600, y: () => 100 }]);
    expect(sideways(find(page))).toBe(false);
    expect(sideways(find(turned(page, 1)))).toBe(true);
    expect(sideways([])).toBe(false);
  });
});

describe('the letters of a line', () => {
  const known = characters("PostProcess:\n  character_dict:\n  - a\n  - ''''\n  - '\"'\n  - \"\\U0001F6B2\"\n  - é\n  - 中\n  - '-'\n");

  it('come from the list that goes with the model', () => {
    expect(known).toEqual(['a', "'", '"', '🚲', 'é', '中', '-', ' ']);
    expect(likely(known)).toEqual([0, 1, 2, 3, 5, 7, 8]);
  });

  it('are the likeliest at each step, a long one only once', () => {
    const steps = [1, 1, 0, 1, 5, 5, 0, 8, 8, 2];
    const answers = new Float32Array(steps.length * 9);
    steps.forEach((c, i) => (answers[i * 9 + c] = 0.8));
    answers[4 * 9 + 6] = 0.9; // 中, which an English book won't have.
    expect(said(answers, steps.length, known, likely(known))).toEqual({ text: "aaé '", sure: expect.closeTo(0.8, 5) });
    expect(said(new Float32Array(9), 1, known, likely(known))).toEqual({ text: '', sure: 0 });
  });
});

describe('a page', () => {
  /** A line of print at a height, from one place across to another. */
  const line = (text: string, y: number, from: number, to: number, lean = 0): { text: string; line: Line } => {
    const long = Math.hypot(1, lean);
    return { text, line: { x: from, y: y + from * lean, way: [1 / long, lean / long], bend: [0, 0, 0], from: 0, to: (to - from) * long, tall: 30 } };
  };

  it('is put together from its lines: paragraphs, divided words, and no page number', () => {
    const lines = [
      line('In Chancery 7', 40, 300, 700),
      line('Fog everywhere. Fog up the river, where it flows among mead-', 160, 140, 900),
      line('ows; fog down the river. Fog on the Essex marshes, fog on the', 200, 100, 900),
      line('Kentish heights.', 240, 100, 350),
      line('“Mlud,” says Mr. Tangle.', 280, 140, 500),
      line('A chapter ends, and well-', 400, 100, 900),
      line('Known words go on.', 440, 100, 400),
      line('8', 600, 490, 510),
    ];
    const page = 'Fog everywhere. Fog up the river, where it flows among meadows; fog down the river. Fog on the Essex marshes, fog on the Kentish heights.\n\n“Mlud,” says Mr. Tangle.\n\nA chapter ends, and well- Known words go on.';
    expect(asPage([...lines].reverse())).toBe(page);
    const leaning = lines.map(({ text, line: l }) => line(text, l.y, l.x, l.x + l.to, 0.06));
    expect(asPage(leaning)).toBe(page);
  });

  it('keeps a first line that only looks like a heading', () => {
    expect(asPage([line('It was the summer of 1894', 40, 100, 900), line('when he came.', 80, 100, 400), line('Nobody knew.', 120, 140, 400)])).toBe('It was the summer of 1894 when he came.\n\nNobody knew.');
  });

  it('of an open book is read left, then right', () => {
    const found = [0, 1, 2].flatMap((i) => [line(`right ${'abc'[i]}`, 100 + 40 * i, 600, 1000), line(`left ${'abc'[i]}`, 110 + 40 * i, 100, 500)]);
    expect(asPage(found)).toBe('left a left b left c\n\nright a right b right c');
    expect(asPage([])).toBe('');
  });
});

describe('a photo', () => {
  // Print that reads "ab" the right way up: the bars start at the left, and the second is short.
  const page = photoOf(640, 320, [{ from: 40, to: 600, y: () => 60 }, { from: 40, to: 300, y: () => 100 }]);
  const known = ['a', 'b', ' '];
  let turns = 0;
  /** Reads a line that's the right way up well, and any other badly. */
  const model = (upright: (small: { width: number; height: number; data: Float32Array }) => boolean): Model => {
    let right = false;
    return {
      find: async (small) => ((right = upright(small)), turns++, dark(small)),
      read: async () => ({ answers: Float32Array.from(right ? [0, 0.99, 0, 0] : [0, 0, 0.4, 0]), steps: 1 }),
    };
  };
  // The short bar is lower, and starts at the left.
  const upright = ({ width, height, data }: { width: number; height: number; data: Float32Array }) => width > height && data[Math.round(height * (100 / 320)) * width + Math.round(width * 0.2)] < 0;

  it('is read whichever way up it was taken', async () => {
    for (const [name, photo, looks] of [['upright', page, 1], ['on its side', turned(turned(page, 1), 2), 2], ['upside down', turned(page, 2), 2], ['on its other side', turned(page, 1), 3]] as const) {
      turns = 0;
      expect(await pageIn(photo, known, model(upright)), name).toBe('a a');
      expect(turns, name).toBe(looks);
    }
  });

  it('with no print in it has no words, and what only looks like print is left out', async () => {
    expect(await pageIn(photoOf(64, 64, []), known, model(() => true))).toBe('');
    expect(await pageIn(page, known, model(() => false))).toBe('');
  });
});
