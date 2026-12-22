import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { METRICS, SCORES } from './limits.mjs';

function median(values) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

function medians(names, runs, read) {
  return Object.fromEntries(
    names.map((name) => [name, median(runs.map((run) => read(run, name)))]),
  );
}

function requested(lhr, type) {
  const items = lhr.audits['network-requests']?.details?.items ?? [];
  return items.filter((item) => item.resourceType === type).map((item) => item.url);
}

/** One page, `count` runs one after the other: side by side they would slow each other. */
export async function measure(url, count) {
  const chrome = await launch({ chromeFlags: ['--headless=new', '--no-first-run'] });
  try {
    const runs = [];
    for (let i = 0; i < count; i++) {
      const result = await lighthouse(url, { port: chrome.port, logLevel: 'error' });
      if (!result || result.lhr.runtimeError) {
        throw new Error(`Lighthouse failed on ${url}: ${result?.lhr.runtimeError?.message}`);
      }
      runs.push(result.lhr);
    }
    return {
      scores: medians(Object.keys(SCORES), runs, (lhr, name) =>
        Math.round((lhr.categories[name]?.score ?? 0) * 100),
      ),
      metrics: medians(Object.keys(METRICS), runs, (lhr, name) => lhr.audits[name].numericValue),
      scripts: runs.flatMap((lhr) => requested(lhr, 'Script')),
      speed: median(runs.map((lhr) => lhr.environment.benchmarkIndex)),
      fonts: new Set(runs.flatMap((lhr) => requested(lhr, 'Font'))).size,
    };
  } finally {
    chrome.kill();
  }
}
