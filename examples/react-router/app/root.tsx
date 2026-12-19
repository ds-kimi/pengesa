import { Links, Meta, Outlet, Scripts } from 'react-router';
import type { Route } from './+types/root';
import { guard } from './pengesa.server';

// Root middleware runs before every loader and action, for document and
// data requests alike; the splat route in `routes.ts` extends it to URLs
// the app does not serve.
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request }, next) => (await guard.check(request)) ?? next(),
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}
