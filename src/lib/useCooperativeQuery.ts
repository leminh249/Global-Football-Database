import { useEffect, useMemo, useState } from 'react';

export function useCooperativeQuery<T>(create: () => Generator<void, T>, fallback: T) {
  const [completed, setCompleted] = useState<{ query: typeof create; value: T; error?: unknown }>();
  const first = useMemo(() => {
    const iterator = create();
    return { iterator, step: iterator.next() };
  }, [create]);
  useEffect(() => {
    if (first.step.done) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const scheduler = (globalThis as typeof globalThis & { scheduler?: { yield(): Promise<void> } }).scheduler;
      if (scheduler?.yield) void scheduler.yield().then(run);
      else timer = setTimeout(run, 0);
    };
    const run = () => {
      if (cancelled) return;
      try {
        const step = first.iterator.next();
        if (step.done) setCompleted({ query: create, value: step.value });
        else schedule();
      } catch (error) {
        setCompleted({ query: create, value: fallback, error });
      }
    };
    schedule();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [create, first, fallback]);
  if (completed?.query === create && completed.error) throw completed.error;
  return {
    result: first.step.done ? first.step.value : (completed?.value ?? fallback),
    pending: !first.step.done && completed?.query !== create,
  };
}
