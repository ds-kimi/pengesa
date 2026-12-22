import { searchProducts } from '@/lib/store/products';

export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <main>
      <h1>Fernhill</h1>
      <ul>
        {searchProducts('').map(({ id, name, price_cents }) => (
          <li key={id}>
            {name}, £{(price_cents / 100).toFixed(2)}
          </li>
        ))}
      </ul>
    </main>
  );
}
