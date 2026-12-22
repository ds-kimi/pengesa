import localFont from 'next/font/local';

const text = localFont({
  src: '../fonts/text.woff2',
  weight: '200 800',
  style: 'normal',
  variable: '--font-text',
  display: 'swap',
});

// Not preloaded: a page without italics never asks for it.
const italic = localFont({
  src: '../fonts/text-italic.woff2',
  weight: '200 800',
  style: 'italic',
  variable: '--font-italic',
  display: 'swap',
  preload: false,
});

const code = localFont({
  src: '../fonts/code.woff2',
  weight: '200 800',
  style: 'normal',
  variable: '--font-code',
  display: 'swap',
  adjustFontFallback: false,
});

export const fontVariables = `${text.variable} ${italic.variable} ${code.variable}`;
