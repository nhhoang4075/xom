import type { QueryKey } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { failureToast, scopeIdFor } from "#src/lib/optimistic-patch.ts";
import { useToast } from "#src/providers/toast.tsx";

export type OptimisticActionOptions<Patch, Context> = {
  queryKey: QueryKey;
  save: (patch: Patch) => Promise<void>;
  optimistic: (patch: Patch) => Context | Promise<Context>;
  rollback: (patch: Patch, context: Context) => void;
  onSettled?: () => void | Promise<void>;
  errorMessage?: (error: unknown, patch: Patch) => string | undefined;
};

export function useOptimisticAction<Patch, Context>(options: OptimisticActionOptions<Patch, Context>) {
  const { toast } = useToast();
  const latest = useRef({ options, toast });
  latest.current = { options, toast };
  const retry = useRef<(patch: Patch) => void>(() => {});
  const mutation = useMutation<void, unknown, Patch, Context>({
    scope: { id: scopeIdFor(options.queryKey) },
    retry: false,
    mutationFn: (patch) => latest.current.options.save(patch),
    onMutate: (patch) => latest.current.options.optimistic(patch),
    onError: (error, patch, context) => {
      if (context !== undefined) latest.current.options.rollback(patch, context);
      latest.current.toast(
        failureToast(() => retry.current(patch), latest.current.options.errorMessage?.(error, patch)),
      );
    },
    onSettled: () => latest.current.options.onSettled?.(),
  });
  retry.current = mutation.mutate;
  return { run: mutation.mutate, isPending: mutation.isPending };
}
