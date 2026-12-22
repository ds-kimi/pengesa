import type { MetadataRoute } from 'next';
import { sitePages } from '../lib/seo/pages.ts';
import { site } from '../lib/site.ts';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return sitePages()
    .filter(({ hidden }) => !hidden)
    .map(({ path, changed }) => ({
      url: site.url + path,
      ...(changed ? { lastModified: changed } : {}),
    }));
}
