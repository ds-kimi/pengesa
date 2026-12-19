import { findGuarded } from './actions';

export default function GuardedPage() {
  return (
    <form action={findGuarded}>
      <input name="name" />
      <button type="submit">find</button>
    </form>
  );
}
