// Three fixed club matches, with injected storage and immutable session progression.
export const BONSPIEL_ROUNDS = Object.freeze([
  Object.freeze({ name: 'Quarterfinal', iceSheetId: 'alpine', rivalSkipId: 'maren', ends: 4, difficulty: 'club' }),
  Object.freeze({ name: 'Semifinal', iceSheetId: 'keen', rivalSkipId: 'sora', ends: 4, difficulty: 'club' }),
  Object.freeze({ name: 'Championship Final', iceSheetId: 'bonspiel', rivalSkipId: 'callum', ends: 6, difficulty: 'veteran' }),
]);
export const BONSPIEL_STORAGE_KEY = 'emberfrost.alpine-bonspiel.v1';
const freshProgress = () => ({ version: 1, round: 0, champion: false });
function validatedProgress(value) {
  if (!value || value.version !== 1 || !Number.isInteger(value.round)
    || value.round < 0 || value.round >= BONSPIEL_ROUNDS.length
    || typeof value.champion !== 'boolean' || value.champion && value.round !== 2) return freshProgress();
  return { version: 1, round: value.round, champion: value.champion };
}
export function loadBonspielProgress(storage) {
  try { return validatedProgress(JSON.parse(storage?.getItem(BONSPIEL_STORAGE_KEY) ?? 'null')); }
  catch { return freshProgress(); }
}
export function saveBonspielProgress(storage, progress) {
  const next = validatedProgress(progress);
  try { storage?.setItem(BONSPIEL_STORAGE_KEY, JSON.stringify(next)); } catch { /* Keep session progress if storage is blocked. */ }
  return next;
}
export const getBonspielRound = progress => BONSPIEL_ROUNDS[validatedProgress(progress).round];
// Only a completed Foxes win advances; losses, blanks and ties never unlock a round.
export function advanceBonspielProgress(progress, winner) {
  const next = validatedProgress(progress);
  if (winner !== 0 || next.champion) return next;
  if (next.round === BONSPIEL_ROUNDS.length - 1) next.champion = true;
  else next.round++;
  return next;
}
export const resetBonspielProgress = storage => saveBonspielProgress(storage, freshProgress());
