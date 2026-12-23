// Draws HTML strings. Opening a page takes longer than most drawings, so a
// page is used again by the next one.
async function png(page, { width, height, transparent }) {
  await page.setViewportSize({ width, height });
  return page.screenshot({ omitBackground: transparent === true });
}

/** One page unless `pages` says more, in CSS pixels: 96 to the inch. */
function pdf(page, { width, height, pages = 1 }) {
  const size = { width: `${width}px`, height: `${height}px` };
  return page.pdf({ ...size, printBackground: true, pageRanges: `1-${pages}` });
}

/** `render` and `pdf`, both taking HTML and an exact size. */
export function drawer(browser) {
  const free = [];
  const draw = async (take, html, width, height, options) => {
    const page = free.pop() ?? (await browser.newPage({ deviceScaleFactor: 1 }));
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const bytes = await take(page, { ...options, width, height });
    free.push(page);
    return bytes;
  };
  return { render: draw.bind(null, png), pdf: draw.bind(null, pdf) };
}
