import { readFileSync } from 'node:fs';
const load = name => readFileSync(name + '.js', 'utf8');
const pieces = new Function('window', load('zangstukken') + ';return window.zangstukken')({});
const { buildRun, assessTone, passed } = new Function(
  load('zangles') + ';return {buildRun,assessTone,passed}'
)();
describe('MuseScore exam pieces', () => {
  it.each([
    [0, 12, 31, 20, 55, 2, 30],
    [1, 16, 64, 24, 100, 1, 72]
  ])(
    'retains the source bars and playback timing for piece %i',
    (i, bars, notes, total, sounded, rests, duration) => {
      const piece = pieces[i];
      expect(piece.bars).toHaveLength(bars);
      expect(piece.bars.flat().filter(([key]) => key)).toHaveLength(notes);
      for (const bar of piece.bars) expect(bar.reduce((n, [, len]) => n + len, 0)).toEqual(8);
      expect(piece.order).toHaveLength(total);
      const run = buildRun(piece, piece.order, piece.bpm);
      expect(run.events.filter(e => e.key)).toHaveLength(sounded);
      expect(run.events.filter(e => !e.key)).toHaveLength(rests);
      expect(run.duration).toBe(duration);
    }
  );
  it('follows first and second endings, then returns to Fine', () => {
    expect(pieces[0].order).toEqual([
      1, 2, 3, 4, 1, 2, 5, 6, 7, 8, 9, 10, 7, 8, 11, 12, 1, 2, 5, 6
    ]);
    expect(pieces[1].order).toEqual(Array.from({ length: 24 }, (_, i) => (i % 16) + 1));
  });
  it('practises only the requested bars at the chosen tempo', () => {
    const run = buildRun(pieces[1], [11, 12], 20);
    expect(run.duration).toBe(12);
    expect(run.events[0].end).toBe(0.75);
    expect(run.events.at(-1)).toMatchObject({ key: 0, start: 9, end: 12 });
  });
  it('handles octave choice, detuning, silence and insufficient data', () => {
    expect(assessTone(60, 48.2, true)).toBe('Juist');
    expect(assessTone(60, 48.2, false)).toBe('Te laag');
    expect(assessTone(60, 60.5, true)).toBe('Te hoog');
    expect(assessTone(0, null, true)).toBe('Stilte');
    expect(assessTone(60, null, true)).toBe('Geen toon');
    expect(passed({ samples: 0, hits: 0 })).toBe(false);
    expect(passed({ samples: 6, hits: 3 })).toBe(true);
  });
});
