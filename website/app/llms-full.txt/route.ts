import { llmsFullText } from '../../lib/seo/words/llms.ts';

export const dynamic = 'force-static';

export function GET() {
  return new Response(llmsFullText(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
