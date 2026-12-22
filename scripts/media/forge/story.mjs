// The forge recording as frames: an app whose query is safe and whose rule
// is broken, the map, one detector, its proof, then the detector at work.
import { brandSvgs } from '../brand/svg.mjs';
import { framePage } from '../scenes/page.mjs';
import { typed } from '../scenes/story.mjs';
import { highlight } from '../scenes/terminal.mjs';

const MARKS = [
  {
    step: 1,
    key: 'leak',
    caption: "Ann opens Bob's invoice",
    mark: /"owner_id":"bob"/g,
    cls: 'leak',
  },
  { step: 2, key: 'map', caption: 'The map: where to look', mark: /GET \/api\/invoices\/:id/g },
  { step: 3, key: 'detector', caption: 'A rule only this app has' },
  { step: 4, key: 'check', caption: 'No proof, no detector', mark: /proved(?= {2})/g },
  {
    step: 5,
    key: 'refused',
    caption: 'Set to block: a query that names no owner never runs',
    mark: /PENGESA_BLOCKED/g,
  },
  {
    step: 6,
    key: 'own',
    caption: 'Owner added to the query: Ann gets hers',
    mark: /"owner_id":"ann"/g,
  },
  { step: 6, key: 'other', caption: "And nothing of Bob's", mark: /null/g },
];

const HOLD = { map: 4200, detector: 5200, check: 3800 };

function endCard(fonts, layout) {
  const height = layout.caption * 2.4;
  const logo = brandSvgs()['lockup-on-dark.svg'].replace(
    /width="\d+" height="\d+"/,
    `height="${height}"`,
  );
  const body = `<div style="margin:auto;display:grid;gap:${height / 2}px;justify-items:center">${logo}<pre>npx pengesa forge map</pre></div>`;
  return framePage(fonts, layout, { step: '', caption: 'What only your app knows, checked', body });
}

/** Every frame of the forge recording for one layout, from a real run. */
export function forgeStory(run, fonts, layout) {
  const frames = MARKS.flatMap(({ step, key, caption, mark, cls = 'ok' }) => {
    const { command, output } = run[key];
    const frame = (body) => framePage(fonts, layout, { step, caption, body });
    return typed(frame, command, highlight(output, mark, cls), HOLD[key] ?? 2600);
  });
  return [...frames, { ms: 2600, html: endCard(fonts, layout) }];
}
