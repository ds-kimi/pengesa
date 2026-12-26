// Prints the day of every page as JSON. `next.config.ts` asks once, for all workers of a build.
import { knownDays } from '../../lib/seo/dates.ts';
import { sitePages } from '../../lib/seo/pages.ts';

sitePages();
process.stdout.write(JSON.stringify([...knownDays]));
