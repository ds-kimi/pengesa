import { Suspense } from 'react';
import { usersNamedUnsafe } from '@/lib/db';

type Search = Promise<{ name?: string }>;

async function Users({ searchParams }: { searchParams: Search }) {
  const { name = '' } = await searchParams;
  const users = await usersNamedUnsafe(name);
  return (
    <ul id="users">
      {users.map((user) => (
        <li key={user.id}>{`user:${user.name}`}</li>
      ))}
    </ul>
  );
}

export default function UsersPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p>loading</p>}>
      <Users searchParams={searchParams} />
    </Suspense>
  );
}
