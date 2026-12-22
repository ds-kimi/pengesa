export const NEVER: RegExp =
  /(?:^|\/)(?:node_modules|bower_components|storybook-static|\.(?!well-known$)[^/]+)$/;
const MADE = /(?:^|\/)(?:dist|build|out|coverage|vendor)$/;
const BESIDE_THE_APP =
  /(?:^|\/)(?:public|static|tests?|__tests__|__mocks__|e2e|cypress|fixtures|examples?|stories|migrations)$/;

/** True for a folder whose name says that it is not the app. */
export function isBeside(path: string, isPackage: boolean): boolean {
  const isRoute = /(?:^|\/)(?:app|pages)\//.test(path);
  return isRoute ? isPackage && MADE.test(path) : MADE.test(path) || BESIDE_THE_APP.test(path);
}
