'use client';

import { type ReactNode, useEffect, useRef } from 'react';

/** Marks a figure that is still below the window, and marks it again when it is reached. */
function drawWhenSeen(element: HTMLElement): (() => void) | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  if (element.getBoundingClientRect().top < innerHeight) return undefined;
  element.dataset.drawn = 'wait';
  const watcher = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      element.dataset.drawn = 'now';
      watcher.disconnect();
    },
    { rootMargin: '0px 0px -20% 0px' },
  );
  watcher.observe(element);
  return () => {
    watcher.disconnect();
    delete element.dataset.drawn;
  };
}

interface DrawnProps {
  className?: string | undefined;
  children: ReactNode;
}

/**
 * Lets a figure draw itself once, when it comes into view. The page is served with it finished,
 * and it stays so for who asked for less motion. Styles read `data-drawn`: `wait`, then `now`.
 */
export function Drawn({ className, children }: DrawnProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => (box.current ? drawWhenSeen(box.current) : undefined), []);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}
