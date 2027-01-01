// Immutable local ice conditions. Alpine is the exact original integrator tuning.
const sheets = [
  { id: 'alpine', name: 'Sheet 01 · Alpine Night', dragMultiplier: 1, curlMultiplier: 1,
    sweepCarryMultiplier: 1, tint: '#bdd6d4', overlay: '#00000000', description: 'Balanced pebble · familiar carry and curl' },
  { id: 'keen', name: 'Sheet 02 · Keen Championship', dragMultiplier: 0.92, curlMultiplier: 1.14,
    sweepCarryMultiplier: 1.08, tint: '#aec8dd', overlay: '#4773a322', description: 'Fast slate-blue ice · responsive brush' },
  { id: 'frosted', name: 'Sheet 03 · Frosted Pond', dragMultiplier: 1.09, curlMultiplier: 0.86,
    sweepCarryMultiplier: 1.18, tint: '#dce8e6', overlay: '#eefaff38', description: 'Heavy frost · tight curl, rewarding carry' },
  { id: 'bonspiel', name: 'Sheet 04 · Bonspiel Swing', dragMultiplier: 0.98, curlMultiplier: 1.26,
    sweepCarryMultiplier: 1.06, tint: '#dfd4b7', overlay: '#e8b36525', description: 'Lantern-warm ice · big late bend around cover' },
];
export const ICE_SHEETS = Object.freeze(sheets.map(sheet => Object.freeze(sheet)));
export const DEFAULT_SHEET_ID = 'alpine';
export const getIceSheet = id => ICE_SHEETS.find(sheet => sheet.id === id) ?? ICE_SHEETS[0];
