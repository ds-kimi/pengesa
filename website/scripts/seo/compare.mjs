/** The addresses that are new, say something else, or are gone. */
export function compare(before, after) {
  return {
    added: Object.keys(after).filter((address) => !(address in before)),
    changed: Object.keys(after).filter(
      (address) => address in before && before[address] !== after[address],
    ),
    removed: Object.keys(before).filter((address) => !(address in after)),
  };
}

/** https://www.indexnow.org/documentation. The key is proved by a file at the root of the site. */
export function announcement(addresses, key) {
  const { host, origin } = new URL(addresses[0]);
  return { host, key, keyLocation: `${origin}/${key}.txt`, urlList: addresses };
}
