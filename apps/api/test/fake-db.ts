import { vi } from "vitest";

type Operation = "delete" | "insert" | "select" | "selectDistinct" | "update";

type QueuedResult = {
  operation: Operation;
  value: unknown;
};

export function createFakeDb(results: QueuedResult[]) {
  const calls: Array<{ operation: Operation; methods: Array<[string, unknown[]]> }> = [];

  function start(operation: Operation) {
    const next = results.shift();
    if (!next || next.operation !== operation) {
      throw new Error(`Expected ${next?.operation ?? "no operation"}, received ${operation}`);
    }

    const call = { operation, methods: [] as Array<[string, unknown[]]> };
    calls.push(call);
    const builder = createBuilder(next.value, call.methods);
    return builder;
  }

  return {
    db: {
      delete: vi.fn<() => ReturnType<typeof start>>(() => start("delete")),
      insert: vi.fn<() => ReturnType<typeof start>>(() => start("insert")),
      select: vi.fn<() => ReturnType<typeof start>>(() => start("select")),
      selectDistinct: vi.fn<() => ReturnType<typeof start>>(() => start("selectDistinct")),
      update: vi.fn<() => ReturnType<typeof start>>(() => start("update")),
    },
    calls,
    remaining: () => results.length,
  };
}

function createBuilder(value: unknown, calls: Array<[string, unknown[]]>) {
  const builder = {
    from: (...args: unknown[]) => record("from", args),
    innerJoin: (...args: unknown[]) => record("innerJoin", args),
    limit: (...args: unknown[]) => record("limit", args),
    offset: (...args: unknown[]) => record("offset", args),
    onConflictDoNothing: (...args: unknown[]) => record("onConflictDoNothing", args),
    onConflictDoUpdate: (...args: unknown[]) => record("onConflictDoUpdate", args),
    orderBy: (...args: unknown[]) => record("orderBy", args),
    returning: (...args: unknown[]) => record("returning", args),
    set: (...args: unknown[]) => record("set", args),
    values: (...args: unknown[]) => record("values", args),
    where: (...args: unknown[]) => record("where", args),
    // Drizzle query builders are awaitable; this fake mirrors that behavior.
    // oxlint-disable-next-line unicorn/no-thenable
    then: (
      resolve: (result: unknown) => unknown,
      reject?: (error: unknown) => unknown,
    ): Promise<unknown> => Promise.resolve(value).then(resolve, reject),
  };

  function record(method: string, args: unknown[]) {
    calls.push([method, args]);
    return builder;
  }

  return builder;
}
