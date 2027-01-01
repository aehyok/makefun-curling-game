// Reproducible offline report: every line uses release + the real 90 Hz match clock.
import assert from 'node:assert/strict';
import { DRILLS, playDrillShot, gradeDrill, drillAdvice } from '../game/src/tactical-drills.js';
import { buttonDistance } from '../game/src/curling-rules.js';
const rows = DRILLS.map((drill, index) => {
  const m = playDrillShot(index, drill.solution, drill.sweepFrom ?? Infinity);
  const grade = gradeDrill(index, m);
  assert.equal(grade.stars, 3, `${drill.id}: ${grade.explanation}`);
  const advice = playDrillShot(index, drillAdvice(index), drill.sweepFrom ?? Infinity);
  assert.equal(gradeDrill(index, advice, { adviceUsed: true }).stars, 2);
  const counter = m.stones.find(s => s.id === (drill.id === 'raise-guard' ? drill.guardId : 16));
  return { drill: drill.id, aimX: drill.solution.aimX, weight: drill.solution.weight,
    turn: drill.solution.spin === 1 ? 'in' : 'out', brushFrom: drill.sweepFrom ?? 'none',
    counterMeters: counter.active ? +buttonDistance(counter).toFixed(4) : 'out', stars: grade.stars };
});
console.table(rows);
console.log(`Verified ${rows.length} winning lines at 90 Hz and ${rows.length} Ask Skip fallbacks.`);
