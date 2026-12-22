import { brandFile } from '../../lib/brand.ts';

export const dynamic = 'force-static';

export const GET = () => brandFile('favicon.ico', 'image/x-icon');
