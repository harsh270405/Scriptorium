import { useEffect, useRef } from 'react';

// Positions are fractions of the photo: the lamp, and where its light lands.
const LAMP = { x: 0.458, y: 0.15, halfWidth: 0.06 };
const POOL = { x: 0.57, y: 0.82, halfWidth: 0.32 };
const COUNT = 70;

const newMote = () => ({
  along: Math.random(),
  across: Math.random() * 2 - 1,
  size: 0.5 + Math.random() * 1.3,
  fall: 0.006 + Math.random() * 0.014,
  sway: Math.random() * Math.PI * 2,
});

/** Dust drifting through the lamp's beam. Stops when off-screen, hidden or under reduced motion. */
export default function HeroDust() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const motes = Array.from({ length: COUNT }, newMote);
    let width = 0;
    let height = 0;
    let request = 0;
    let visible = true;
    let last = performance.now();

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };

    const frame = (now) => {
      const seconds = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.clearRect(0, 0, width, height);
      for (const mote of motes) {
        mote.along = (mote.along + mote.fall * seconds) % 1;
        mote.sway += seconds * 0.35;
        const across = mote.across + Math.sin(mote.sway) * 0.09;
        const spread = LAMP.halfWidth + (POOL.halfWidth - LAMP.halfWidth) * mote.along;
        const x = (LAMP.x + (POOL.x - LAMP.x) * mote.along + across * spread) * width;
        const y = (LAMP.y + (POOL.y - LAMP.y) * mote.along) * height;
        // Brightest partway down, fading at the ends and sides of the beam.
        const light = Math.sin(Math.PI * mote.along) * Math.max(0, 1 - across * across);
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 255, 255, ${0.65 * light})`;
        ctx.arc(x, y, mote.size, 0, Math.PI * 2);
        ctx.fill();
      }
      request = requestAnimationFrame(frame);
    };

    const update = () => {
      cancelAnimationFrame(request);
      last = performance.now();
      if (visible && !document.hidden) request = requestAnimationFrame(frame);
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    visibilityObserver.observe(canvas);
    document.addEventListener('visibilitychange', update);
    update();

    return () => {
      cancelAnimationFrame(request);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return <canvas ref={ref} className="hero-dust" />;
}
