import { AsyncLocalStorage } from "node:async_hooks";
import type { Db, Tx } from "@xom/db";

const transactionContext = new AsyncLocalStorage<Tx>();

/** Route db calls made by a handler to the idempotency transaction when one is active. */
export function transactionAwareDb(db: Db): Db {
  return new Proxy(db, {
    get(target, property) {
      const activeTransaction = transactionContext.getStore();
      if (property === "transaction") {
        if (activeTransaction) return (callback: (tx: Tx) => unknown) => callback(activeTransaction);

        const transaction = Reflect.get(target, property, target) as (...args: unknown[]) => unknown;
        return (callback: (tx: Tx) => unknown, ...options: unknown[]) =>
          Reflect.apply(transaction, target, [
            (tx: Tx) => transactionContext.run(tx, () => callback(tx)),
            ...options,
          ]);
      }

      const source = activeTransaction ?? target;
      const value = Reflect.get(source, property, source);
      return typeof value === "function" ? value.bind(source) : value;
    },
  });
}
