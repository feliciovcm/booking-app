// A fake of @segment/analytics-next, installed for every test in setup.ts. It records what
// the app sends, and runs our source middleware the way Segment would, so tests see the
// event as it would leave the browser.
import type { MiddlewareFunction } from "@segment/analytics-next";

type Call = { method: string; args: unknown[] };

const state = {
  loads: [] as { writeKey: string }[],
  calls: [] as Call[],
  middleware: [] as MiddlewareFunction[],
  anonymousId: "anon-123",
  /** Like an ad blocker: analytics.js never loads, so user() never settles. */
  blocked: false,
};

const record = (method: string) => async (...args: unknown[]) => {
  state.calls.push({ method, args });
};

const instance = {
  page: record("page"),
  track: record("track"),
  identify: record("identify"),
  reset: record("reset"),
  addSourceMiddleware: async (fn: MiddlewareFunction) => {
    state.middleware.push(fn);
    return instance;
  },
  user: () => (state.blocked ? new Promise<never>(() => {}) : Promise.resolve({ anonymousId: () => state.anonymousId })),
  // Like the real AnalyticsBrowser, a thenable: a promise that returns it adopts it. Our lib
  // must not let that happen (it used to, and only the typecheck caught it).
  then(resolve: (value: [unknown, unknown]) => unknown) {
    return Promise.resolve(resolve([{ loaded: true }, {}]));
  },
};

export const fakeSegment = {
  state,
  reset() {
    state.loads = [];
    state.calls = [];
    state.middleware = [];
    state.anonymousId = "anon-123";
    state.blocked = false;
  },
  /** Only the calls of one method, e.g. "track". */
  callsOf: (method: string) => state.calls.filter((c) => c.method === method).map((c) => c.args),
  /** Runs a raw event through the registered middleware and returns what Segment would send. */
  async throughMiddleware(event: Record<string, unknown>) {
    let current: { obj: Record<string, unknown> } | null = { obj: event };
    for (const fn of state.middleware) {
      const input: { obj: Record<string, unknown> } = current!;
      current = null;
      await fn({ payload: input as never, next: (p) => (current = p as never) });
      if (!current) return null;
    }
    return current!.obj;
  },
};

export const AnalyticsBrowser = {
  load(settings: { writeKey: string }) {
    state.loads.push(settings);
    return instance;
  },
};
