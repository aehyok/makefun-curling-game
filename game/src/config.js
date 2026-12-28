// SI units. x is across the sheet; y runs from the hack to the far house.
export const ICE = Object.freeze({ halfWidth: 2.375, hack: 0, nearHog: 6.4,
  hog: 32, tee: 38.4, back: 40.23, length: 41.8, house: 1.829, radius: 0.145 });
export const PHYSICS = Object.freeze({ step: 1 / 90, friction: 0.115,
  restitution: 0.94, sweepFriction: 0.74, sweepCurl: 0.34, stopSpeed: 0.022 });
export const TEAMS = Object.freeze([
  { name: 'Ember Foxes', short: 'FOXES', color: '#ed684e', dark: '#a62d24', light: '#ffc5a0', mark: 'FOX' },
  { name: 'Frost Herons', short: 'HERONS', color: '#4ab9cf', dark: '#1557a3', light: '#b6ecf1', mark: 'HERON' },
]);
export const VIEW = Object.freeze({ width: 1280, height: 720, scale: 85,
  originX: 66, originY: 392, startY: 30.6, right: 948 });
export const COLORS = Object.freeze({ ink: '#101e24', cream: '#f1dfbb', gold: '#c8a675',
  muted: '#8eaaa9', panel: '#14292e', line: '#355056' });
export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
