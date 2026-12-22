import { Day } from '../../components/blog/post/facts.tsx';
import prose from '../../components/docs/prose.module.css';
import { Breadcrumbs } from '../../components/site/trail/breadcrumbs.tsx';
import { metadataOf } from '../../lib/seo/metadata.ts';
import styles from '../plain.module.css';
import { readReleases, renderNotes } from './notes.tsx';

export const metadata = metadataOf('/changelog');

export default async function Changelog() {
  const releases = await Promise.all(
    readReleases().map(async (release) => ({ ...release, body: await renderNotes(release.notes) })),
  );
  return (
    <div className={styles.page}>
      <Breadcrumbs trail={[{ path: '/changelog', label: 'Changelog' }]} />
      <h1>Changelog</h1>
      {releases.map(({ version, date, address, body }) => (
        <section key={version}>
          <h2 id={`v${version}`}>{version}</h2>
          <p>
            <Day day={date} />, <a href={address}>on GitHub</a>
          </p>
          <div className={prose.prose}>{body}</div>
        </section>
      ))}
    </div>
  );
}
