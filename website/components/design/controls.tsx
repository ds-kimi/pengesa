import { Button, ButtonLink } from '../ui/button/button.tsx';
import { CopyButton } from '../ui/button/copy-button.tsx';
import { Field } from '../ui/field/field.tsx';
import styles from './samples.module.css';

export function ControlSamples() {
  return (
    <section className={styles.samples}>
      <h2>Buttons, links and fields</h2>
      <div className={styles.row}>
        <ButtonLink look="main" href="#main">
          Read the code on GitHub
        </ButtonLink>
        <ButtonLink href="#quiet">Open the playground</ButtonLink>
        <CopyButton text="npm install pengesa" what="the install command" />
        <Button busy="Searching">Search</Button>
        <Button disabled>Search</Button>
        <a href="#link">What pengesa misses</a>
      </div>
      <div className={styles.row}>
        <Field label="Search products" defaultValue="O'Brien" />
        <Field label="Name of the author" hint="As it appears on GitHub." placeholder="ds-kimi" />
        <Field label="Date" defaultValue="2027-02-30" error="February has no 30th day." />
        <Field label="Dialect" defaultValue="sqlite" disabled />
      </div>
    </section>
  );
}
