// IP parsing, CIDR matching and client address resolution (D6: the client
// IP is never guessed from headers unless the user says a proxy is trusted).
export { type Cidr, cidrContains, IpList, parseCidr } from './cidr.ts';
export { type AddressSource, resolveClientIp, type TrustProxy } from './client.ts';
export { formatIp, normalizeIp } from './format.ts';
export { type ParsedIp, parseIp } from './parse.ts';
export { compileRestrict, type RestrictCheck } from './restrict.ts';
