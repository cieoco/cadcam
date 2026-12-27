import { fingerCut } from './finger-cut.js';

/** Tool path for panels with open cuts: finger reliefs plus narrow slot bottoms. */
export const panelCut = (outline, diameter) => fingerCut(outline, diameter, true);
