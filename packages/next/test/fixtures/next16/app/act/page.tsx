import { findUsers } from './actions';

export default function ActPage() {
  return (
    <form action={findUsers}>
      <input name="name" />
      <button type="submit">find</button>
    </form>
  );
}
