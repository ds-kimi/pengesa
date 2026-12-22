# `wave.scan`: one address is scanning your app

One address asked for 15 different probe paths within 60 seconds: files and admin pages that
a Node app does not have. One event stands for the whole scan. The single requests are
[probe events](probes.md).

## Attack or false alarm

- **Any public server gets these**, all day. A scan alone
  means that you are on the internet.
- **A security scan that you ordered**: a false alarm.
- **All events show one address, and it is your proxy**: set
  [`trustProxy`](../guides/configuration.md#the-client-address). The rule counts by address.

## What to do now

1. Look at whether one of the paths answered something else than 404. The event lists
   them. A file that was served is the real problem: remove it, and change the secrets
   in it.
2. Look at what the same address did after the scan. Another rule may have its name.
3. Refuse the address for a while, if the noise bothers you.

## Change what the rule does

Refuse an address for ten minutes after its scan. Both lines are needed:

```js config
waves: { block: '10m' },
rules: { 'wave.scan': 'block' },
```

Back to reporting, or without your own scanner:

```js config
rules: { 'wave.scan': 'monitor' },
allow: [{ ip: '198.51.100.20', rules: ['wave.scan'] }],
```

## What it misses

- A slow scan, or one from many addresses.
- In an app that runs in several copies, each copy sees its part of the scan and refuses for
  itself.

The details are in [limits](../limits.md#attack-waves).
