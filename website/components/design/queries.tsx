import type { Part } from '../ui/query/parts.ts';
import { chartClass, Query } from '../ui/query/query.tsx';

const FIRST: Part[] = [{ text: 'SELECT name, price FROM products' }];
const ATTACK: Part[] = [
  { text: "WHERE name = '" },
  { text: "'", as: 'breach', label: 'closes the string' },
  { text: ' ' },
  { text: 'OR', as: 'breach', label: 'adds a condition' },
  { text: ' ' },
  { text: '1', as: 'breach' },
  { text: '=', as: 'breach' },
  { text: '1', as: 'breach' },
  { text: ' ' },
  { text: '--', as: 'breach', label: 'hides the rest' },
  { text: "'" },
];
const NAME: Part[] = [
  { text: "WHERE name = '" },
  { text: "O''Brien", as: 'value', label: 'still one value' },
  { text: "'" },
];

export function QuerySamples() {
  return (
    <>
      <section className={chartClass} aria-label="A value that became code">
        <Query lines={[FIRST, ATTACK]} />
      </section>
      <section className={chartClass} aria-label="A value that stayed a value">
        <Query lines={[FIRST, NAME]} />
      </section>
    </>
  );
}
