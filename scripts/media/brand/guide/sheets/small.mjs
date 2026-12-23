// The surfaces and the pictures, in small.

/** Files of a folder, all as tall as each other. */
const row = (folder, height, names) =>
  names.map(
    (name) => `<img src="${folder}/${name}.svg" alt="" style="height:${height}px;width:auto">`,
  );

const wall = (title, words, images) =>
  `<section class="sheet"><h2>${title}</h2><p>${words}</p><div class="wall grow">${images.join('')}</div></section>`;

export const social = () =>
  wall(
    'Profiles and posts',
    'Words stay out of what each platform covers. The sizes, the covered zones and where they were read are in the list of formats.',
    [
      ...row('03-social', 150, ['x/header', 'linkedin/person-cover', 'github/social-preview']),
      ...row('03-social', 190, [
        'youtube/channel-banner',
        'x/post-forge',
        'discord/server-banner',
        'open-graph/how',
      ]),
      ...row('03-social', 236, [
        'instagram/square-slogan',
        'instagram/portrait-place',
        'instagram/portrait-how',
        'instagram/story-slogan',
        'instagram/story-how',
        'tiktok/cover-slogan',
        'instagram/highlight-start',
        'instagram/highlight-attacks',
      ]),
    ],
  );

export const paper = () =>
  wall(
    'Ads, slides and print',
    'An ad has the logo, one line and at most one command. A printed page has 3 mm of bleed on every side.',
    [
      ...row('04-ads', 84, ['leaderboard-728x90', 'mobile-banner-320x50']),
      ...row('04-ads', 220, ['medium-rectangle-300x250', 'large-rectangle-336x280']),
      ...row('05-slides', 220, ['title', 'content-example']),
      ...row('04-ads', 280, ['half-page-300x600', 'wide-skyscraper-160x600', 'portrait-300x1050']),
      ...row('08-print', 280, ['poster-a3', 'stickers-a4', 'business-card-front']),
    ],
  );

export const pictures = () =>
  `<section class="sheet night"><h2>Pictures that say it without the logo</h2><div class="row grow" style="--n:3;gap:20px;grid-auto-rows:1fr">${[
    ['breaks', 'One of these values is not one value any more'],
    ['query', 'The same query, with a name and with an attack'],
    ['gates', 'The four calls'],
    ['threshold', 'What the door lets in'],
    ['loom', 'The value is the shuttle'],
    ['horizon', 'The wall, at night'],
  ]
    .map(
      ([name, words]) =>
        `<figure><img src="06-pictures/${name}.svg" alt="" style="width:100%"><figcaption>${words}</figcaption></figure>`,
    )
    .join('')}</div></section>`;
