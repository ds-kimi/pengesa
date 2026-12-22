import { brandFile } from '../../lib/brand.ts';

export const dynamic = 'force-static';

export const GET = () => brandFile('favicon.svg', 'image/svg+xml');
