// Adjudicated outcomes reuse cached previews; advice advances the legal search across frames.
import { TEAMS } from './config.js';
import { cloneStones } from './ice-physics.js';
import { adjudicate, deliveryContext, scoreEnd, inFreeGuardZone } from './curling-rules.js';
import { searchShots } from './skip-ai.js';
export const scoreLabel = score => score.team === null ? 'BLANK' : `${TEAMS[score.team].short} +${score.points}`;
export const signedScore = (score, team) => score.team === null ? 0 : score.points * (score.team === team ? 1 : -1);
export function forecastOutcome(m, stones, id, context = deliveryContext(m.stones, m.current, m.delivered + 1)) {
  const result = adjudicate(cloneStones(stones), id, context);
  const shooter = result.stones.find(s => s.id === id);
  const removed = context.before.filter(s => s.active && !result.stones.find(a => a.id === s.id)?.active);
  const impacts = stones.find(s => s.id === id)?.touched;
  const warning = result.violation ? 'FIVE-ROCK FOUL · guards restored' : shooter?.reason === 'hogged' ? 'HOGGED' : !shooter?.active ? 'OUT OF PLAY' : '';
  return { stones: result.stones, score: scoreEnd(result.stones), removed: removed.length,
    opponentsOut: removed.filter(s => s.team !== shooter?.team).length,
    kind: removed.length || impacts ? 'TAKEOUT / HIT' : shooter?.active && inFreeGuardZone(shooter) ? 'GUARD' : 'DRAW',
    warning, violation: result.violation };
}
export function tacticalForecast(m, preview, sweptPreview) {
  if (!preview || !sweptPreview) return null;
  const context = deliveryContext(m.stones, m.current, m.delivered + 1);
  return { dry: forecastOutcome(m, preview.stones, 999, context), brushed: forecastOutcome(m, sweptPreview.stones, 999, context),
    protectedIds: context.protectedIds, remaining: Math.max(0, 5 - m.delivered) };
}
export function hammerStrategy(m) {
  const team = m.current, name = TEAMS[m.hammer].short;
  const margin = m.totals[team] - m.totals[1 - team];
  const plan = m.end >= m.ends ? (margin > 0 ? 'Protect lead · win this end' : 'Score to win · final / extra')
    : margin > 0 ? 'Protect the lead' : team !== m.hammer ? 'Guard the center · steal' : 'Play for two · blank keeps hammer';
  return `${name} HAMMER / ${plan}`;
}
const turnKey = m => `${m.end}:${m.delivered}:${m.current}`;
const aimKey = aim => `${aim.aimX}:${aim.aimY}:${aim.weight}:${aim.spin}`;
export function createSkipAdvice() {
  let search = null, turn = '', aim = '';
  return {
    get pending() { return search !== null; },
    cancel() { search = null; },
    start(m, spec) { turn = turnKey(m); aim = aimKey(spec); search = searchShots(m, 'veteran'); },
    advance(m, spec) {
      if (!search) return null;
      if (m.phase !== 'aim' || turn !== turnKey(m) || aim !== aimKey(spec)) { search = null; return null; }
      const began = performance.now();
      for (let i = 0; i < 3; i++) {
        const result = search.next();
        if (result.done) { search = null; return result.value; }
        if (performance.now() - began >= 5) break;
      }
      return null;
    },
  };
}
