import { index, type RouteConfig, route } from '@react-router/dev/routes';

// The splat route matters: middleware runs only when some route matches,
// and without it a scanner's `/.env` would never reach the root's.
export default [index('routes/home.tsx'), route('*', 'routes/not-found.tsx')] satisfies RouteConfig;
