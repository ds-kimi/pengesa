import { Limits, Measured } from '../components/home/evidence.tsx';
import { Forge } from '../components/home/forge.tsx';
import { Hero } from '../components/home/hero.tsx';
import { Ordinary } from '../components/home/ordinary.tsx';
import { Start } from '../components/home/start.tsx';
import { PageData } from '../components/site/trail/structured.tsx';
import { metadataOf } from '../lib/seo/metadata.ts';

export const metadata = metadataOf('/');

export default function Home() {
  return (
    <>
      <PageData path="/" />
      <Hero />
      <Ordinary />
      <Forge />
      <Measured />
      <Limits />
      <Start />
    </>
  );
}
