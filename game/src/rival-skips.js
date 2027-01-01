// Original club rivals: tactical preferences are independent of execution difficulty.
const skips = [
  { id: 'maren', name: 'Maren Solberg', title: 'Club Skip', description: 'Balanced all-court curling',
    weights: { guard: 1, freeze: 1, protection: 1, removal: 1, draw: 1, hammer: 1 }, refinement: 0, precision: 1 },
  { id: 'sora', name: 'Sora Takahashi', title: 'Guard Architect', description: 'Build cover, freeze, steal',
    weights: { guard: 1.7, freeze: 2.5, protection: 2.2, removal: 0.75, draw: 0.95, hammer: 1 }, refinement: 0, precision: 1 },
  { id: 'torsten', name: 'Torsten Lind', title: 'Heavy Peeler', description: 'Clear threats, hit and roll',
    weights: { guard: 0.65, freeze: 0.7, protection: 0.8, removal: 2.3, draw: 0.85, hammer: 0.95 }, refinement: 0, precision: 1 },
  { id: 'callum', name: 'Callum Reid', title: 'Bonspiel Veteran', description: 'Precise draws, patient hammer',
    weights: { guard: 1.05, freeze: 1.2, protection: 1.3, removal: 1, draw: 1.45, hammer: 1.5 }, refinement: 2, precision: 0.65 },
];
export const RIVAL_SKIPS = Object.freeze(skips.map(skip => Object.freeze({ ...skip, weights: Object.freeze(skip.weights) })));
export const DEFAULT_SKIP_ID = 'maren';
export const getRivalSkip = id => RIVAL_SKIPS.find(skip => skip.id === id) ?? RIVAL_SKIPS[0];
