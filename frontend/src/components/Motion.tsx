import { motion, useReducedMotion } from 'motion/react';
import type { PropsWithChildren } from 'react';

export const timing = { duration: .18, ease: [.2, .7, .3, 1] as const };

/** Content stays interactive throughout; reduced motion removes movement. */
export function Reveal({ children, className }: PropsWithChildren<{ className?: string }>) {
  const reduced = useReducedMotion();
  return <motion.div className={className} initial={reduced ? false : { opacity: 0, y: 6 }}
    animate={{ opacity: 1, y: 0 }} transition={timing}>{children}</motion.div>;
}

export const dialogMotion = {
  initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: timing,
};
