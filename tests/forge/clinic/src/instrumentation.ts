import { register as pengesa } from 'pengesa/next';
import { guardConfig } from './server/guard-config';

export function register() {
  pengesa(guardConfig());
}
