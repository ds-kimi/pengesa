#!/usr/bin/env node
// `pnpm media`: rebuilds brand/ and docs/media/ from a real run of the demo
// shop and of the app in docs/guides/forge.md. Needs the demo built
// (`pnpm demo` does it, or this script runs its prepare step when .next is
// missing), ffmpeg and curl on the PATH, and a Chrome or the Playwright
// Chromium. `pnpm media brand` rebuilds brand/ alone and needs only the
// browser; `pnpm media brand 02-icons` one folder of it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBrand } from './brand/index.mjs';
import { openBrowser } from './browser.mjs';
import { recordDashboard } from './demo/dashboard.mjs';
import { recordInit } from './demo/init.mjs';
import { recordShop } from './demo/shop.mjs';
import { encodeGif, encodeMp4 } from './encode/ffmpeg.mjs';
import { renderFrames } from './encode/frames.mjs';
import { fontCss } from './fonts.mjs';
import { recordForge } from './forge/record.mjs';
import { forgeStory } from './forge/story.mjs';
import { heroPage } from './scenes/cards.mjs';
import { LAYOUTS } from './scenes/layouts.mjs';
import { story } from './scenes/story.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const demo = join(repo, 'examples', 'demo');
const media = join(repo, 'docs', 'media');

async function record() {
  if (!existsSync(join(demo, '.next', 'BUILD_ID'))) {
    execFileSync(process.execPath, [join(demo, 'scripts', 'prepare.mjs')], { stdio: 'inherit' });
  }
  const off = await recordShop(demo, { PENGESA_MODE: 'off' });
  const block = await recordShop(demo, { DEMO_MODE: 'block' });
  return { off, block, init: recordInit(demo) };
}

async function film(browser, frames, name, layout) {
  const work = mkdtempSync(join(tmpdir(), 'pengesa-media-'));
  try {
    const list = await renderFrames(browser, frames, layout, work);
    encodeMp4(list, join(media, `${name}.mp4`));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function filmForge(browser, fonts) {
  const frames = forgeStory(await recordForge(repo), fonts, LAYOUTS.wide);
  await film(browser, frames, 'forge', LAYOUTS.wide);
  encodeGif(join(media, 'forge.mp4'), join(media, 'forge.gif'), 800);
}

async function main() {
  const [part, only] = process.argv.slice(2);
  mkdirSync(media, { recursive: true });
  const browser = await openBrowser();
  try {
    console.log('brand:', (await buildBrand(browser, join(repo, 'brand'), only)).length, 'files');
    if (part === 'brand') return;
    const run = await record();
    const views = {
      wide: LAYOUTS.wide.dashboard,
      tall: LAYOUTS.tall.dashboard,
      docs: { width: 1280, height: 1200, scale: 2, scroll: false },
    };
    const shots = await recordDashboard(browser, demo, run.block.events, views);
    const fonts = fontCss();
    await film(browser, story(run, fonts, LAYOUTS.wide, shots.wide), 'demo', LAYOUTS.wide);
    await film(browser, story(run, fonts, LAYOUTS.tall, shots.tall), 'demo-vertical', LAYOUTS.tall);
    encodeGif(join(media, 'demo.mp4'), join(media, 'demo.gif'), 800);
    await filmForge(browser, fonts);
    writeFileSync(
      join(media, 'hero.png'),
      await browser.render(heroPage(fonts, LAYOUTS.wide, run), 1280, 720),
    );
    writeFileSync(join(media, 'dashboard.png'), shots.docs.open);
    console.log(`media: ${media}`);
  } finally {
    await browser.close();
  }
}

await main();
