import { shop } from './holes/shop/index.ts';
import { proveKey } from './support/prove.ts';

proveKey(shop, "/api/products?q=x'+UNION+SELECT+1,2,3,4+--");
