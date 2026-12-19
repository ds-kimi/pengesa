// Headless Chromium for every still and frame. The Chrome already on the
// machine is tried first so `pnpm media` needs no browser download; the one
// Playwright caches is the fallback. PENGESA_MEDIA_CHROME points at another.
import { chromium } from 'playwright-core';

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
 * exact size and returns PNG bytes; `page` hands out a page for live URLs.
 */
export async function openBrowser() {
  const browser = await launch();
  const render = async (html, width, height, options = {}) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot({ omitBackground: options.transparent === true });
    await page.close();
    return png;
  };
  const page = (width, height, scale = 1) =>
    browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  return { render, page, close: () => browser.close() };
}
