import { register as pengesa } from 'pengesa/next';
import { securityConfig } from './lib/security';

export function register() {
  pengesa(securityConfig());
}
