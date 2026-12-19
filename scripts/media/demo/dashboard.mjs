// The local dashboard, started with `npx pengesa dashboard` on the events of
// the block-mode run and photographed headless: the list, then one event open.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function startDashboard(demo, cwd) {
  const bin = join(demo, 'node_modules', '.bin', 'pengesa');
  const child = spawn(bin, ['dashboard', 'events.jsonl', '--port', '0'], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const url = out.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (url) resolve({ url: url[0], stop: () => child.kill('SIGKILL') });
    });
    child.once('exit', (code) => reject(new Error(`dashboard exited with ${code}: ${out}`)));
  });
}

async function shoot(browser, url, { width, height, scale, scroll = true }) {
  const page = await browser.page(width, height, scale);
  await page.goto(url);
  await page.waitForSelector('details.event');
  const list = await page.screenshot();
  // The oldest SQL block is the curl shown in the recording; the list is newest first.
  const event = page.locator('details.event.block:has(code:text-is("sqli.sink"))').last();
  await event.locator('summary').click();
  // Opened at the foot of the list, the event's body would be below the fold
  // of a short viewport; a tall one keeps the counters in view instead.
  if (scroll) await event.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(150);
  const open = await page.screenshot();
  await page.close();
  return { list, open };
}

/**
 * Screenshots of the dashboard for each named viewport in `views`, from the
 * given events. The dashboard and its temp folder are gone when it returns.
 */
export async function recordDashboard(browser, demo, events, views) {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-media-'));
  writeFileSync(
    join(dir, 'events.jsonl'),
    events.map((event) => JSON.stringify({ pengesa: event })).join('\n'),
  );
  const dashboard = await startDashboard(demo, dir);
  try {
    const shots = {};
    for (const [name, view] of Object.entries(views))
      shots[name] = await shoot(browser, dashboard.url, view);
    return shots;
  } finally {
    dashboard.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}
