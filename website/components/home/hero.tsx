import { install } from '../../content/home.ts';
import { showEveryRow } from '../../lib/check/examples.ts';
import { site } from '../../lib/site.ts';
import { Check } from '../check/check.tsx';
import { ButtonLink } from '../ui/button/button.tsx';
import { CodeBlock } from '../ui/code/code-block.tsx';
import styles from './home.module.css';

export function Hero() {
  return (
    <>
      <div className={styles.hero}>
        <h1>Stops attacks at the query, inside your Node app</h1>
        <div className={styles.pitch}>
          <p>
            pengesa is an open source package for Next.js, Express, Fastify, Hono and Koa. It
            watches the queries, commands, files and connections of your app, and refuses one only
            when a value from a visitor became part of the code.
          </p>
          <ButtonLink look="main" href={site.repository}>
            Read the code on GitHub
          </ButtonLink>
        </div>
        <CodeBlock name="Terminal" text={install} />
      </div>
      <Check start={showEveryRow} plays />
    </>
  );
}
