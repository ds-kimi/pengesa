import { register as pengesa } from 'pengesa/next';

// The mode comes from the environment so the same build can be run in block
// mode and in monitor mode. `sqli.sink` is a preview rule: block mode alone
// does not make it block, so it is set to `block` by name.
export function register() {
  const block = process.env.FIXTURE_MODE === 'block';
  pengesa({
    mode: block ? 'block' : 'monitor',
    rules: block ? { 'sqli.sink': 'block' } : {},
  });
}
