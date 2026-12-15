export function createSerialQueue() {
  const tails = new Map<string, Promise<void>>();

  const run = (key: string, task: () => Promise<void>): Promise<void> => {
    const tail = (tails.get(key) ?? Promise.resolve()).then(task);
    const next = tail.catch(() => {});
    tails.set(key, next);
    void next.then(() => {
      if (tails.get(key) === next) tails.delete(key);
    });
    return tail;
  };

  const idle = async (): Promise<void> => {
    while (tails.size > 0) await Promise.all([...tails.values()]);
  };

  return { run, idle };
}

export type SerialQueue = ReturnType<typeof createSerialQueue>;
