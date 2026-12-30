import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { duration, motionBetween } from './motion';
import { warmCurtain, prepareCurtain, mountCurtain } from './curtain';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)');

// The top-level React pages are statically imported. Start their above-the-fold
// imagery during descent, without making navigation depend on any network response.
function warmPage(path, home) {
  const src = {
    '/': innerWidth <= 640 ? home?.replace('.webp', '-mobile.webp') : home,
    '/projects': '/assets/home/hero-hotel.webp',
    '/services': '/assets/services/hero-hospitality.webp',
    '/about': '/assets/home/hero-lobby.webp',
  }[path];
  if (src) {
    const image = new Image();
    image.src = src;
    image.decode?.().catch(() => {});
  }
}

function descend(scene, swap) {
  const { paint, layer } = mountCurtain(scene);
  const media = reduced();
  const start = performance.now();
  let frame,
    timer,
    swapped = false,
    disposed = false;
  const cancel = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    window.removeEventListener('pagehide', finish);
    window.removeEventListener('resize', finish);
    window.removeEventListener('wheel', finish);
    window.removeEventListener('touchmove', finish);
    document.removeEventListener('visibilitychange', finish);
    media.removeEventListener?.('change', finish);
    layer.remove();
  };
  function finish() {
    cancel();
    if (!swapped) swap();
  }
  function step(now) {
    const t = Math.max(0, (now - start) / duration.cascade);
    if (t >= 1) return finish();
    if (!swapped && t >= 0.5) {
      // Pin one frame exactly to the opaque center even on a dropped frame.
      paint(0.5);
      layer.dataset.phase = 'covered';
      swapped = true;
      flushSync(swap);
    } else {
      paint(t);
      if (swapped && layer.dataset.phase !== 'reveal') layer.dataset.phase = 'reveal';
    }
    if (!disposed) frame = requestAnimationFrame(step);
  }
  window.addEventListener('pagehide', finish);
  window.addEventListener('resize', finish);
  window.addEventListener('wheel', finish, { passive: true });
  window.addEventListener('touchmove', finish, { passive: true });
  document.addEventListener('visibilitychange', finish);
  media.addEventListener?.('change', finish);
  timer = setTimeout(finish, duration.cascade + 120);
  frame = requestAnimationFrame(step);
  return cancel;
}

// Keep a single real route mounted. The URL/history belong to React Router;
// cancelling an effect never navigates, replays a click or clones account data.
export function useCurtainLocation(destination, disabled, home) {
  const [page, setPage] = useState(destination);
  const quietUntil = useRef(0);
  useLayoutEffect(() => {
    if (disabled || reduced().matches) return;
    warmCurtain();
  }, [disabled]);
  useLayoutEffect(() => {
    if (page === destination) return;
    const kind = motionBetween(page.pathname, destination.pathname);
    const show = () => setPage(destination);
    if (
      kind !== 'cascade' ||
      disabled ||
      document.hidden ||
      reduced().matches ||
      document.documentElement.classList.contains('balqees-reduce-motion')
    ) {
      show();
      return;
    }
    if (performance.now() < quietUntil.current) {
      quietUntil.current = performance.now() + 390;
      show();
      return;
    }
    try {
      warmPage(destination.pathname, home);
      const scene = prepareCurtain();
      if (scene) {
        quietUntil.current = performance.now() + duration.cascade;
        return descend(scene, show);
      }
      warmCurtain();
    } catch {
      // A missing image or unavailable canvas must never strand a visitor.
    }
    show();
    // The visible page changes at midpoint. Only new navigations or settings
    // changes should dispose of the in-flight animation, not that commit.
  }, [destination, disabled]);
  return page;
}
