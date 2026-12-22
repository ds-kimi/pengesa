import { clinic } from './holes/clinic/index.ts';
import { proveKey } from './support/prove.ts';

proveKey(clinic, "/api/results?code=x'+UNION+SELECT+1+--");
