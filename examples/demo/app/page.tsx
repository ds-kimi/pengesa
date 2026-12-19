import { searchProducts } from '@/lib/shop/queries';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const products = searchProducts(q);
  return (
    <main>
      <h1>Demo shop</h1>
      <p>Vulnerable on purpose. Never deploy it.</p>
      <form>
        <input name="q" defaultValue={q} placeholder="Search" />
        <button type="submit">Search</button>
      </form>
      <ul>
        {products.map((product) => (
          <li key={product.name}>
            {product.name}: {product.price} EUR
          </li>
        ))}
      </ul>
      <p>
        <a href="/coupon">Coupon</a> · <a href="/api/export?rows=5">Export orders</a> ·{' '}
        <a href="/api/download?file=invoice-1001.txt">Invoice 1001</a>
      </p>
    </main>
  );
}
