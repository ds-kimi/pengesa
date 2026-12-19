import { withPengesa } from 'pengesa/next';
import { fixtureConfig } from './lib/pengesa-config';

// The app's own proxy logic, composed with pengesa's request layer.
function own(request: Request): Response | undefined {
  if (new URL(request.url).pathname === '/from-proxy') return new Response('from proxy');
  return undefined;
}

export const proxy = withPengesa(own, fixtureConfig());

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
