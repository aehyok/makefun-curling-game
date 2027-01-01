// Broadcast analytics from adjudicated boards. Pure functions; no browser or match writes.
import { ICE } from './config.js';
import { buttonDistance, inHouse, inFreeGuardZone, scoreEnd } from './curling-rules.js';

const emptyTeam = () => ({ shots: 0, pctSum: 0, draws: 0, drawPctSum: 0,
  guards: 0, guardPctSum: 0, takeouts: 0, takeoutPctSum: 0,
  hammerEnds: 0, hammerConversions: 0, steals: 0, lastGrade: null });
export const createMatchStats = () => ({ teams: [emptyTeam(), emptyTeam()], lastGrade: null });

// Calls cover AI shots without an explicit kind; raises and freezes remain draw-weight shots.
export function classifyShotKind(spec = {}) {
  if (['hit', 'takeout'].includes(spec.kind)) return 'takeout';
  if (['draw', 'guard'].includes(spec.kind)) return spec.kind;
  const call = (spec.call ?? '').toLowerCase();
  if (/takeout|\bhit\b|peel|double/.test(call)) return 'takeout';
  if (/raise|freeze|draw/.test(call)) return 'draw';
  if (/guard/.test(call)) return 'guard';
  return spec.weight > 44 ? 'takeout' : 'draw';
}
const signedScore = (score, team) => score.team === null ? 0 : score.points * (score.team === team ? 1 : -1);

// Call immediately after adjudication, while current/activeId still identify the delivery.
export function gradeDelivery(m, result) {
  const stones = result.stones ?? m.stones, before = m.context?.before ?? [];
  const stone = stones.find(s => s.id === m.activeId), team = stone?.team ?? m.current;
  const kind = classifyShotKind(m.lastShot ?? { call: m.call });
  const opponents = before.filter(s => s.active && s.team !== team);
  const after = new Map(stones.map(s => [s.id, s]));
  const removed = opponents.filter(s => !after.get(s.id)?.active).length;
  const moved = opponents.some(s => {
    const next = after.get(s.id);
    return next && Math.hypot(next.x - s.x, next.y - s.y) > 1e-8;
  });
  const score = scoreEnd(stones), improved = signedScore(score, team) > signedScore(scoreEnd(before), team);
  const grade = (pct, label) => ({ pct, kind, label, team });
  if (result.violation || stone?.reason === 'free guard violation') return grade(0, 'FGZ foul');
  if (stone?.reason === 'hogged') return grade(0, 'Hogged');
  if (!stone?.active && !removed) return grade(0, 'Through');
  if (kind === 'takeout') {
    if (removed && (stone?.active || improved)) return grade(100, 'Takeout');
    if (removed || improved) return grade(75, 'Takeout');
    return grade(stone?.touched || moved ? 50 : 25, 'Takeout');
  }
  if (kind === 'guard') {
    if (stone?.active && inFreeGuardZone(stone)) return grade(Math.abs(stone.x) <= 0.9 ? 100 : 75, 'Guard');
    return grade(stone && inHouse(stone) ? 50 : 25, 'Guard');
  }
  if (stone?.active && (buttonDistance(stone) <= 0.61 + ICE.radius || score.team === team && score.ranked[0]?.id === stone.id)) return grade(100, 'Draw');
  if (stone?.active && buttonDistance(stone) <= 1.22 + ICE.radius || improved) return grade(75, 'Draw');
  return grade(stone && inHouse(stone) ? 50 : 25, 'Draw');
}

function copyStats(stats = createMatchStats()) {
  return { teams: stats.teams.map(t => ({ ...t, lastGrade: t.lastGrade ? { ...t.lastGrade } : null })),
    lastGrade: stats.lastGrade ? { ...stats.lastGrade } : null };
}
export function recordDeliveryStats(stats, grade) {
  const next = copyStats(stats), t = next.teams[grade.team];
  const [count, sum] = grade.kind === 'guard' ? ['guards', 'guardPctSum']
    : grade.kind === 'takeout' ? ['takeouts', 'takeoutPctSum'] : ['draws', 'drawPctSum'];
  t.shots++; t.pctSum += grade.pct; t[count]++; t[sum] += grade.pct;
  t.lastGrade = { ...grade }; next.lastGrade = { ...grade };
  return next;
}
export function recordEndStats(stats, summary, hammer) {
  const next = copyStats(stats);
  next.teams[hammer].hammerEnds++;
  if (summary.team !== null && summary.points >= 1) {
    if (summary.team === hammer) next.teams[hammer].hammerConversions++;
    else next.teams[summary.team].steals++;
  }
  return next;
}
export function summarizeTeamStats(stats, team) {
  const t = stats?.teams?.[team] ?? emptyTeam();
  const average = (sum, count) => count ? Math.round(sum / count) : null;
  return { ...t, lastGrade: t.lastGrade ? { ...t.lastGrade } : null,
    shootingPct: average(t.pctSum, t.shots), drawPct: average(t.drawPctSum, t.draws),
    guardPct: average(t.guardPctSum, t.guards), takeoutPct: average(t.takeoutPctSum, t.takeouts),
    hammerPct: average(t.hammerConversions * 100, t.hammerEnds) };
}
export const formatShotGrade = grade => grade ? `${grade.pct}% ${grade.label}` : '—';
