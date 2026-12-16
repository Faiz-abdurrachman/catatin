import type { Transition } from "framer-motion";

/**
 * Calibrated "Agar-Agar" Jelly Physics Module for Framer Motion.
 * Volume-preserving squash-and-stretch (scaleX > 1, scaleY < 1 on press)
 * calibrated by physical element mass.
 */

export const JELLY_SPRING: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 15,
  mass: 0.72,
};

export const JELLY_GENTLE: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 18,
  mass: 0.85,
};

export const JELLY_POP: Transition = {
  type: "spring",
  stiffness: 480,
  damping: 16,
  mass: 0.68,
};

export const JELLY_TAB_SLIDE: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 22,
  mass: 0.75,
};

export const jellyButtonProps = {
  whileHover: { scale: 1.045, y: -2 },
  whileTap: { scaleX: 1.1, scaleY: 0.86, y: 1.5 },
  transition: JELLY_SPRING,
};

export const jellyPillProps = {
  whileHover: { scale: 1.055, y: -1.5 },
  whileTap: { scaleX: 1.09, scaleY: 0.87, y: 1 },
  transition: JELLY_SPRING,
};

export const jellyCardHoverProps = {
  whileHover: { y: -3, scale: 1.007 },
  transition: JELLY_GENTLE,
};

export const jellyTileProps = {
  whileHover: { scale: 1.016, y: -2 },
  whileTap: { scaleX: 1.028, scaleY: 0.965, y: 0.5 },
  transition: JELLY_SPRING,
};

export function staggerJellyTransition(
  index: number,
  stepSec = 0.045
): Transition {
  return { ...JELLY_GENTLE, delay: index * stepSec };
}
