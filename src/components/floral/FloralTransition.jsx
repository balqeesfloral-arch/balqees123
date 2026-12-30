import { Component, createRef } from 'react';
import { specimens } from './specimens';
import { duration, motionBetween, particles, render, reveal } from './motion';
import './floral.css';

const reduced = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.classList.contains('balqees-reduce-motion');

// Only a short-lived, inert view of the public catalog is retained. The new React
// route commits normally, including effects, scroll handling and data requests.
function previousView(main, pathname) {
  if (
    !/^\/(?:services|projects|store(?:\/[^/]+)?|about|certification)?\/?$/.test(pathname) ||
    document.body.classList.contains('individual-account-active') ||
    main.querySelector('form,dialog[open],iframe,video,[role=dialog]')
  )
    return null;
  const bounds = main.getBoundingClientRect();
  if (bounds.bottom < 0 || bounds.top >= innerHeight || main.getElementsByTagName('*').length > 950)
    return null;
  const copy = main.cloneNode(true);
  copy.style.background = 'var(--paper)';
  copy.removeAttribute('id');
  copy.removeAttribute('tabindex');
  for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
  for (const field of copy.querySelectorAll('input,textarea,select')) {
    field.value = '';
    field.disabled = true;
  }
  for (const img of copy.querySelectorAll('img')) img.loading = 'lazy';
  const mask = document.createElement('div');
  mask.className = 'floral-previous';
  Object.assign(copy.style, {
    position: 'absolute',
    top: bounds.top + 'px',
    left: bounds.left + 'px',
    width: bounds.width + 'px',
  });
  mask.append(copy);
  return mask;
}

export default class FloralTransition extends Component {
  page = createRef();
  last = -Infinity;
  quietUntil = 0;
  stop = () => {};
  componentDidMount() {
    if (!this.props.disabled && !reduced()) {
      const warm = () => {
        if (!this.props.disabled && !reduced()) specimens();
      };
      if (window.requestIdleCallback) {
        const id = requestIdleCallback(warm, { timeout: 240 });
        this.cancelWarm = () => cancelIdleCallback(id);
      } else {
        const id = setTimeout(warm, 90);
        this.cancelWarm = () => clearTimeout(id);
      }
    }
  }
  getSnapshotBeforeUpdate(prev) {
    const { pathname, disabled } = this.props;
    if (pathname === prev.pathname) return null;
    const kind = motionBetween(prev.pathname, pathname);
    if (!kind || disabled || reduced() || document.hidden) return null;
    if (performance.now() < this.quietUntil) return { rapid: true };
    return { kind, old: previousView(this.page.current, prev.pathname) };
  }
  componentDidUpdate(prev, _, snapshot) {
    if (prev.pathname !== this.props.pathname || this.props.disabled) this.stop();
    if (!snapshot) return;
    if (snapshot.rapid) {
      this.quietUntil = performance.now() + 390;
      return;
    }
    try {
      this.play(snapshot);
    } catch {
      this.stop();
    }
  }
  componentWillUnmount() {
    this.cancelWarm?.();
    this.stop();
  }
  play({ kind, old }) {
    const w = innerWidth,
      h = innerHeight;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !w || !h) return;
    const full = kind === 'cascade',
      rtl = document.documentElement.dir === 'rtl';
    const scale = Math.min(devicePixelRatio || 1, 1.25, Math.sqrt(980000 / (w * h)));
    canvas.width = Math.round(w * scale);

    // Let the compositor carry the whole wave even if a catalog response
    // briefly occupies the main thread. JS only animates the local flutter.
    const track = full && canvas.animate && h >= w * 0.55;
    const padding = track ? Math.ceil(Math.max(50, h * 0.12)) : 0;
    canvas.height = Math.round((h + 2 * padding) * scale);
    ctx.scale(scale, scale);
    if (track) {
      canvas.style.top = -padding + 'px';
      canvas.style.height = h + 2 * padding + 'px';

      ctx.translate(0, padding);
    }
    const bank = specimens();
    if (!bank.ready) return;
    const items = particles(w, h, full);
    const layer = document.createElement('div');
    layer.className = 'floral-transition';
    layer.dataset.motion = kind;
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('inert', '');
    if (old) layer.append(old);
    layer.append(canvas);
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let frame,
      timeout,
      arrival,
      disposed = false;
    const stop = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchmove', stop);
      media.removeEventListener?.('change', stop);
      arrival?.cancel();
      layer.remove();
      this.stop = () => {};
    };
    this.stop = stop;
    this.last = performance.now();
    this.quietUntil = this.last + duration[kind];
    if (track)
      canvas.animate(
        [{ transform: 'translate3d(0,' + -h + 'px,0)' }, { transform: 'translate3d(0,' + h + 'px,0)' }],
        { duration: duration[kind], fill: 'both' },
      );
    const paint = (now) => {
      const t = Math.max(0, (now - this.last) / duration[kind]);
      if (t >= 1 || disposed) {
        stop();
        return;
      }

      render(ctx, bank, items, w, h, t, full, rtl, padding);
      frame = requestAnimationFrame(paint);
    };
    document.addEventListener('visibilitychange', stop);
    window.addEventListener('pagehide', stop);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchmove', stop, { passive: true });
    media.addEventListener?.('change', stop);
    timeout = setTimeout(stop, duration[kind] + 45);
    this.page.current.after(layer);
    if (!old)
      arrival = this.page.current.animate?.([{ opacity: 0.55 }, { opacity: 1 }], {
        duration: full ? 310 : 220,
        easing: 'ease-out',
      });
    reveal(old, kind);
    paint(this.last);
  }
  render() {
    return (
      <main ref={this.page} id="main-content" tabIndex={-1} className="page-content">
        {this.props.children}
      </main>
    );
  }
}
