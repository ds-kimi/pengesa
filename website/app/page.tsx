import { ButtonLink } from '../components/ui/button/button.tsx';
import { site } from '../lib/site.ts';
import styles from './page.module.css';

export default function Home() {
  return (
    <div className={styles.page}>
      <h1>{site.name}</h1>
      <p>{site.description}</p>
      <ButtonLink look="main" href={site.repository}>
        Read the code on GitHub
      </ButtonLink>
    </div>
  );
}
