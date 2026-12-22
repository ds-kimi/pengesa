'use client';

// These two have code of their own: only a post that uses one asks for it.
import dynamic from 'next/dynamic';

export const LaterCheck = dynamic(() =>
  import('../../../check/live-check.tsx').then((all) => all.LiveCheck),
);
export const Slider = dynamic(() => import('./slider.tsx').then((all) => all.Slider));
