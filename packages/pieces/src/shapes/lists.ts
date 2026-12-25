/** The list that a map holds for a key. Where there is none it begins an empty one. */
export function listIn<Key, Thing>(
  lists: Map<Key, Thing[]>,
  key: Key,
): Thing[] {
  const had = lists.get(key);
  if (had !== undefined) return had;
  const list: Thing[] = [];
  lists.set(key, list);
  return list;
}
