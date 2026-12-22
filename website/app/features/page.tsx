import prose from '../../components/docs/prose.module.css';
import { Breadcrumbs } from '../../components/site/trail/breadcrumbs.tsx';
import { featureList } from '../../lib/features/list.ts';
import { metadataOf } from '../../lib/seo/metadata.ts';
import { renderNotes } from '../changelog/notes.tsx';
import styles from '../plain.module.css';

export const metadata = metadataOf('/features');

export default async function Features() {
  return (
    <div className={styles.page}>
      <Breadcrumbs trail={[{ path: '/features', label: 'Features' }]} />
      <h1>Features</h1>
      <p>What is in the released version. Each name leads to its guide.</p>
      <div className={prose.prose}>{await renderNotes(featureList())}</div>
    </div>
  );
}
