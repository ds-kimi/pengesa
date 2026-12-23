// Sizes and covered zones were read on 2026-12-23, at the address beside each.
// `most` is the weight in kB that the platform takes, where it says one.
import { LINES, SLOGAN } from '../../../copy.mjs';

/**
 * Headers. A round picture covers the lower left of most of them, so the
 * words start after it and cloth lies under it.
 */
export const HEADERS = [
  // X shows no page to a script; the size is the one of figma.com/resource-library/twitter-banner-size
  // and the covered corner the one of inmotionhosting.com/blog/twitter-header.
  { file: 'x/header', width: 1500, height: 500, safe: [440, 70, 80, 70], both: true, text: SLOGAN },
  // linkedin.com/help/linkedin/answer/a568217; covered: manypixels.co/blog/social-media-design/linkedin-banner-size
  {
    file: 'linkedin/person-cover',
    most: 8000,
    width: 1584,
    height: 396,
    safe: [420, 40, 160, 40],
    both: true,
    text: SLOGAN,
  },
  // linkedin.com/help/linkedin/answer/a563309; covered: the same page of manypixels.co
  {
    file: 'linkedin/page-cover',
    most: 3000,
    width: 1512,
    height: 256,
    safe: [340, 28, 150, 56],
    both: true,
    text: SLOGAN,
    words: 0.72,
  },
  // support.google.com/youtube/answer/10456525: 1235x338 are safe in 2048x1152, so 1544x423 here.
  {
    file: 'youtube/channel-banner',
    most: 6000,
    width: 2560,
    height: 1440,
    safe: [508, 509, 508, 509],
    art: 'panel',
    text: SLOGAN,
    words: 1,
    cell: 16,
  },
  // support.discord.com/hc/en-us/articles/360028716472: the name of the server lies on the top 48 px.
  {
    file: 'discord/server-banner',
    width: 960,
    height: 540,
    safe: [48, 72, 40, 40],
    text: LINES.name.text,
    large: 1.15,
  },
  // redditforcommunity.com/blog/2-minute-quickstart-guide; narrower windows show the middle.
  {
    file: 'reddit/banner-desktop',
    width: 4000,
    height: 192,
    safe: [1464, 18, 1464, 18],
    both: true,
    text: SLOGAN,
    words: 1,
    cell: 6,
  },
  // support.reddithelp.com/hc/en-us/articles/15484339588884: at least 1080x128, here twice that.
  {
    file: 'reddit/banner-phone',
    width: 2160,
    height: 256,
    safe: [420, 24, 420, 24],
    both: true,
    text: SLOGAN,
    words: 1,
    cell: 8,
  },
  // 3:1 in github.com/bluesky-social/social-app, src/view/com/util/UserBanner.tsx; under 1 MB there.
  {
    file: 'bluesky/header',
    most: 1000,
    width: 3000,
    height: 1000,
    safe: [880, 140, 160, 140],
    both: true,
    text: SLOGAN,
  },
  // docs.joinmastodon.org/user/profile: made 1500x500, 2 MB at most.
  {
    file: 'mastodon/header',
    most: 2000,
    width: 1500,
    height: 500,
    safe: [440, 60, 80, 60],
    both: true,
    text: SLOGAN,
    theme: 'paper',
  },
];
