// An in-memory HomeMix tool context: the contract of ctx.data (two partitions, `user` and `household`) with no fetch at all.
// Hidden hook on a test ctx: the per-run budget bookkeeping that `tool()` drives.
export const RUN = Symbol('run')
export type Seed = Record<string, Record<string, unknown>>
export interface CtxOptions {
  target?: 'User' | 'Household'
  user?: { id: string; name: string }
  household?: { id: string; name: string; myRole: 'Guest' | 'Member' | 'Admin' | 'Owner' }
  members?: { id: string; name: string; avatarUrl: string | null; role: 'Guest' | 'Member' | 'Admin' | 'Owner' }[]
  /** Documents of the household partition (the default seed goes to `user`, as in 1.0). */
  householdSeed?: Seed
}

export function makeCtx(seed: Seed = {}, options: CtxOptions = {}) {
  const store: Record<string, Record<string, Record<string, { value: any; version: number }>>> = { user: {}, household: {} }
  const fill = (scope: string, from: Seed) => {
    for (const [c, docs] of Object.entries(from)) {
      store[scope][c] = {}
      for (const [k, v] of Object.entries(docs)) store[scope][c][k] = { value: v, version: 1 }
    }
  }
  fill('user', seed)
  fill('household', options.householdSeed ?? {})
  const target = options.target ?? 'User'
  // `run` counts the ctx calls of the current tool run, `contexts` the context() calls in it (openToolEnv makes one; validation may return before it).
  const calls = { count: 0, run: 0, contexts: 0, fetch: 0, members: 0 }
  const published: { type: string; summary: string; data?: Record<string, unknown> }[] = []
  const part = (scope?: string) => store[scope ?? 'user']
  const spend = () => {
    calls.count++
    if (++calls.run > 100) throw new Error('A tool run may make 100 ctx calls.')
  }
  const doc = (k: string, d: { value: any; version: number }) => ({ key: k, value: JSON.parse(JSON.stringify(d.value)), version: d.version })
  const ctx = {
    // Not counted against the budget (as in HomeMix); the budget itself is per tool run, see `tool()`.
    context: async () => (calls.contexts++, {
      installation: { id: 'inst', target },
      household: target === 'Household' ? (options.household ?? { id: 'h1', name: 'Dom Test', myRole: 'Member' }) : null,
      user: options.user ?? { id: 'u1', name: '' },
    }),
    members: async () => {
      if (target !== 'Household' || options.household?.myRole === 'Guest') throw Object.assign(new Error('forbidden'), { code: 'homemix.forbidden' })
      calls.members++
      spend()
      return options.members ?? []
    },
    data: {
      list: async (c: string, scope?: string) => (spend(), Object.entries(part(scope)[c] ?? {}).map(([k, d]) => doc(k, d))),
      get: async (c: string, k: string, scope?: string) => (spend(), part(scope)[c]?.[k] ? doc(k, part(scope)[c][k]) : null),
      put: async (c: string, k: string, value: any, o: { scope?: string; version?: number } = {}) => {
        spend()
        const p = part(o.scope)
        const cur = p[c]?.[k]
        if (o.version != null && cur && cur.version !== o.version) throw Object.assign(new Error('conflict'), { code: 'homemix.conflict' })
        ;(p[c] ??= {})[k] = { value: JSON.parse(JSON.stringify(value)), version: (cur?.version ?? 0) + 1 }
        return doc(k, p[c][k])
      },
      delete: async (c: string, k: string, o: { scope?: string } = {}) => {
        spend()
        delete part(o.scope)[c]?.[k]
      },
    },
    events: {
      publish: async (type: string, summary: string, data?: Record<string, unknown>) => {
        spend()
        published.push({ type, summary, data })
      },
    },
    fetch: async () => {
      calls.fetch++
      throw new Error('tools must not fetch')
    },
  }
  const values = (c: string, scope: 'user' | 'household' = target === 'Household' ? 'household' : 'user') => Object.values(store[scope][c] ?? {}).map((d) => d.value)
  const run = {
    begin: () => (calls.run = 0, calls.contexts = 0),
    end: () => {
      // At most one: argument validation may return before openToolEnv, a second context() in one run would hide a budget overrun.
      if (calls.contexts > 1) throw new Error(`A tool run calls context() once, it called ${calls.contexts} times.`)
    },
  }
  return { ctx: Object.assign(ctx as any, { [RUN]: run }), store, calls, values, published }
}

/** A tool as HomeMix runs it: each invocation is one run with its own 100-call budget and exactly one context() call. */
export async function tool(name: string): Promise<(args: any, ctx: any) => Promise<any>> {
  const fn = (await import(`../tools-src/${name}.js`)).default
  return async (args, ctx) => {
    const run = ctx[RUN]
    run?.begin()
    const result = await fn(args, ctx)
    run?.end()
    return result
  }
}
