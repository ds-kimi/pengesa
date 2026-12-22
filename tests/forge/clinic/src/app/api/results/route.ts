import { resultByCode } from '@/server/records/results';
import { refuse } from '@/server/reply';

export function GET(request: Request) {
  const result = resultByCode(new URL(request.url).searchParams.get('code') ?? '');
  return result ? Response.json(result) : refuse(404, 'no result with this code');
}
