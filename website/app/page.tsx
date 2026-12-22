import { Limits, Measured } from '../components/home/evidence.tsx';
import { Forge } from '../components/home/forge.tsx';
import { Hero } from '../components/home/hero.tsx';
import { Ordinary } from '../components/home/ordinary.tsx';
import { Start } from '../components/home/start.tsx';

export default function Home() {
  return (
    <>
      <Hero />
      <Ordinary />
      <Forge />
      <Measured />
      <Limits />
      <Start />
    </>
  );
}
