/**
 * Named user-agent groups for `deny.userAgents`, written `'group:<name>'`.
 * Each entry is a token the crawler puts in its user agent, matched as a
 * case-insensitive substring. Only crawlers that announce themselves: a
 * list, not a reputation, so a crawler with a browser's user agent passes.
 */
export const AGENT_GROUPS: Readonly<Record<string, readonly string[]>> = {
  // Crawlers that collect pages for AI training or AI answers.
  'ai-crawlers': [
    'GPTBot',
    'ChatGPT-User',
    'OAI-SearchBot',
    'ClaudeBot',
    'Claude-Web',
    'Claude-User',
    'Claude-SearchBot',
    'anthropic-ai',
    'CCBot',
    'PerplexityBot',
    'Perplexity-User',
    'Bytespider',
    'Google-Extended',
    'Applebot-Extended',
    'Amazonbot',
    'meta-externalagent',
    'meta-externalfetcher',
    'FacebookBot',
    'cohere-ai',
    'cohere-training-data-crawler',
    'Diffbot',
    'YouBot',
    'ImagesiftBot',
    'omgili',
    'Timpibot',
    'AI2Bot',
    'DuckAssistBot',
    'MistralAI-User',
    'PanguBot',
  ],
  // Backlink and SEO tool crawlers.
  'seo-crawlers': [
    'AhrefsBot',
    'AhrefsSiteAudit',
    'SemrushBot',
    'SiteAuditBot',
    'MJ12bot',
    'DotBot',
    'BLEXBot',
    'DataForSeoBot',
    'serpstatbot',
    'Barkrowler',
    'rogerbot',
    'Screaming Frog SEO Spider',
    'SEOkicks',
    'MegaIndex',
    'linkdexbot',
  ],
};
