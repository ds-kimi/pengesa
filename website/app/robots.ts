import type { MetadataRoute } from 'next';
import { site } from '../lib/site.ts';

export const dynamic = 'force-static';

// `*` lets them in already. Their names say that it is meant: a host in front of the site may
// refuse them by default.
const readers = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'Meta-ExternalAgent',
  'MistralAI-User',
  'DuckAssistBot',
  'CCBot',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/' },
      { userAgent: readers, allow: '/' },
    ],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
