// Headless Chromium for every still and frame. The Chrome already on the
// machine is tried first so `pnpm media` needs no browser download; the one
// Playwright caches is the fallback. PENGESA_MEDIA_CHROME points at another.
import { chromium } from 'playwright-core';
import { drawer } from './browser/draw.mjs';

async function launch() {
  const executablePath = process.env.PENGESA_MEDIA_CHROME;
  if (executablePath) return chromium.launch({ executablePath });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return chromium.launch();
  }
}

/**
 * Opens one browser for a whole build. `render` draws an HTML string at an
 * exact size and returns PNG bytes, `pdf` the same as a PDF of one page;
 * `page` hands out a page for live URLs.
 */
export async function openBrowser() {
  const browser = await launch();
  const page = (width, height, scale = 1) =>
    browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  return { ...drawer(browser), page, close: () => browser.close() };
}
