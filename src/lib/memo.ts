/**
 * Small in-memory cache for values read on almost every request (role permissions, setup state,
 * who holds a cash box). Each is a database round trip; on Vercel that is the network trip to Atlas,
 * paid several times per click. Entries live a few seconds and are dropped at once when this
 * server changes the value; another warm server picks the change up when its entry expires.
 *
 * Kept on globalThis so every route of a server process shares one cache.
 */
type Entry = { at: number; ttl: number; v: Promise<unknown> };

declare global {
  // eslint-disable-next-line no-var
  var __jkMemo: Map<string, Entry> | undefined;
}

const store: Map<string, Entry> = (globalThis.__jkMemo ||= new Map());

export function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.v as Promise<T>;
  const v = load();
  store.set(key, { at: Date.now(), ttl: ttlMs, v });
  // never keep a failed read
  v.catch(() => {
    if (store.get(key)?.v === v) store.delete(key);
  });
  if (store.size > 5000) for (const [k, e] of store) if (Date.now() - e.at >= e.ttl) store.delete(k);
  return v;
}

/** Drop every entry whose key starts with `prefix` (call after changing the value). */
export function forget(prefix: string) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}

/** Clear `prefix` entries whenever documents of this schema are written through Mongoose. Add before the model is compiled. */
export function forgetOnWrite(schema: { post: (...a: any[]) => unknown }, prefix: string) {
  const clear = () => forget(prefix);
  schema.post(["save", "deleteOne"], { document: true, query: false }, clear);
  schema.post(["updateOne", "updateMany", "findOneAndUpdate", "findOneAndDelete", "deleteOne", "deleteMany", "replaceOne"], { document: false, query: true }, clear);
  schema.post("insertMany", clear);
}
