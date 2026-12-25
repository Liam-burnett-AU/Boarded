/** Usage: node scripts/replay.ts <recording.json>. Re-scores a test recording. */
import { readFileSync } from 'node:fs';
import { rank, usable } from '../src/guess/score.ts';

const file = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
const samples = usable(file.samples);
const { verdict, ranked } = rank(file.candidates, samples, file.at);
console.log(`truth: ${file.truth} (${file.note})`);
console.log(`verdict: ${verdict}, ${samples.length} of ${file.samples.length} GPS readings used`);
for (const s of ranked.slice(0, 6)) {
  const signals = Object.entries(s.signals).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
  console.log(`${s.candidate.id === file.truth ? '>' : ' '} ${s.total.toFixed(2)} ${s.candidate.mode} ${s.candidate.id} ${s.apart} m | ${signals}`);
}
