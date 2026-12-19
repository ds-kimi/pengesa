import { withPengesa } from 'pengesa/next';
import { fixtureConfig } from './lib/pengesa-config';

// Next 15 runs middleware on the Edge runtime, where `pengesa/next` resolves
// to its Edge build. The app's own middleware logic is composed with it.
function own(request: Request): Response | undefined {
  if (new URL(request.url).pathname === '/from-proxy') return new Response('from middleware');
  return undefined;
}

export const middleware = withPengesa(own, fixtureConfig());

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
