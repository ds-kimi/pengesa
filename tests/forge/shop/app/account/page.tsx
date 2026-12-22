import { currentUser } from '@/lib/auth/session';
import { ordersOf } from '@/lib/orders/read';

export default async function Account() {
  const user = await currentUser();
  if (!user) return <main>Please sign in.</main>;
  return (
    <main>
      <h1>{user.name}</h1>
      <ul>
        {ordersOf(user.id).map(({ id, status }) => (
          <li key={id}>
            Order {id}: {status}
          </li>
        ))}
      </ul>
    </main>
  );
}
