// An in-memory HomeMix tool context: the contract of ctx.data (scope user) with no fetch at all.
export function makeCtx(seed: Record<string, Record<string, unknown>> = {}) {
  const store: Record<string, Record<string, { value: any; version: number }>> = {}
  for (const [c, docs] of Object.entries(seed)) {
    store[c] = {}
    for (const [k, v] of Object.entries(docs)) store[c][k] = { value: v, version: 1 }
  }
  const calls = { count: 0, fetch: 0 }
  const doc = (k: string, d: { value: any; version: number }) => ({ key: k, value: JSON.parse(JSON.stringify(d.value)), version: d.version })
  const ctx = {
    data: {
      list: async (c: string) => (calls.count++, Object.entries(store[c] ?? {}).map(([k, d]) => doc(k, d))),
      get: async (c: string, k: string) => (calls.count++, store[c]?.[k] ? doc(k, store[c][k]) : null),
      put: async (c: string, k: string, value: any, o: { version?: number } = {}) => {
        calls.count++
        const cur = store[c]?.[k]
        if (o.version != null && cur && cur.version !== o.version) throw new Error('conflict')
        ;(store[c] ??= {})[k] = { value: JSON.parse(JSON.stringify(value)), version: (cur?.version ?? 0) + 1 }
        return doc(k, store[c][k])
      },
      delete: async (c: string, k: string) => {
        calls.count++
        delete store[c]?.[k]
      },
    },
    fetch: async () => {
      calls.fetch++
      throw new Error('tools must not fetch')
    },
  }
  const values = (c: string) => Object.values(store[c] ?? {}).map((d) => d.value)
  return { ctx: ctx as any, store, calls, values }
}

export async function tool(name: string): Promise<(args: any, ctx: any) => Promise<any>> {
  return (await import(`../tools-src/${name}.js`)).default
}
