import { site } from '../lib/site.ts';

export default function Home() {
  return (
    <main>
      <h1>{site.name}</h1>
      <p>{site.description}</p>
      <a href={site.repository}>pengesa on GitHub</a>
    </main>
  );
}
