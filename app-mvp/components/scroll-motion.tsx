'use client';

import { useEffect } from 'react';

/**
 * Publishes scroll velocity to CSS, and nothing else.
 *
 * WHY THIS EXISTS RATHER THAN A LIBRARY.
 *
 * Everything else on this site that reacts to scroll is done in pure CSS with
 * `animation-timeline: scroll()` and `view()`, which cost nothing, run on the
 * compositor, and cannot jank because they never touch the main thread.
 *
 * There is exactly one thing CSS cannot do: scroll VELOCITY. Timelines expose
 * how far you have scrolled, never how fast. `CSS.supports('animation-timeline:
 * scroll-velocity()')` is false, checked, not assumed. So velocity is the one
 * effect worth writing JavaScript for, and this is all of it.
 *
 * Reaching for Motion would have meant a new runtime dependency and turning the
 * home page from a server component into a client one, to buy a value this file
 * produces in thirty lines. The trade only makes sense at a scale of animation
 * this site does not have.
 *
 * BATTERY. The loop stops itself about a second after scrolling ends and does
 * not run at all until the first scroll. On the phones this shop is actually
 * browsed on, a permanent requestAnimationFrame loop for a decorative lean is
 * not a reasonable thing to charge someone.
 */

/** Scroll pixels per frame that count as "fast". Above this, velocity saturates. */
const FULL_TILT = 58;

export function ScrollMotion() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const root = document.documentElement;
    let last = window.scrollY;
    let velocity = 0;
    let frame = 0;
    let idleFrames = 0;

    const tick = () => {
      const now = window.scrollY;
      const delta = now - last;
      last = now;

      // Ease toward the frame's delta, then decay, so the value springs back to
      // rest instead of snapping the moment the finger lifts.
      velocity += (delta - velocity) * 0.16;
      velocity *= 0.9;

      const normalised = Math.max(-1, Math.min(1, velocity / FULL_TILT));
      root.style.setProperty('--sv', normalised.toFixed(4));

      // Once the value is small enough to be invisible, stop burning frames.
      if (Math.abs(velocity) < 0.08) {
        idleFrames += 1;
        if (idleFrames > 50) {
          root.style.setProperty('--sv', '0');
          frame = 0;
          return;
        }
      } else {
        idleFrames = 0;
      }
      frame = requestAnimationFrame(tick);
    };

    const start = () => { if (!frame) { idleFrames = 0; frame = requestAnimationFrame(tick); } };

    window.addEventListener('scroll', start, { passive: true });
    return () => {
      window.removeEventListener('scroll', start);
      if (frame) cancelAnimationFrame(frame);
      root.style.removeProperty('--sv');
    };
  }, []);

  return null;
}
