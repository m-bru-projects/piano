import { readFileSync } from 'node:fs';
const source = readFileSync('examen.js', 'utf8');
const { pitch, midi } = new Function(source + ';return {pitch,midi}')();
describe('Exam trainer', () => {
  it('maps both clefs to the right octaves', () => {
    expect([18, 21, 28, 30, 38].map(midi)).toEqual([43, 48, 60, 64, 77]);
  });
  it('rejects silence', () => expect(pitch(new Float32Array(4096), 48000)).toBeNull());
  for (const rate of [44100, 48000, 96000]) {
    it('detects stable voices including detuned tones at ' + rate, () => {
      for (const key of [40, 43.6, 48, 59.7, 60, 69, 76.2, 81]) {
        const period = rate / (440 * 2 ** ((key - 69) / 12));
        const data = Float32Array.from({ length: rate > 60000 ? 8192 : 4096 }, (_, i) => {
          const t = (2 * Math.PI * i) / period;
          return 0.2 * Math.sin(t) + 0.09 * Math.sin(2 * t) + 0.06 * Math.sin(3 * t);
        });
        expect(pitch(data, rate)).toBeCloseTo(key, 1);
      }
    });
  }
});
