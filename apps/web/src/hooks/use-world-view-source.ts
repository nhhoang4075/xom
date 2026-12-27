import { useQuery } from "@tanstack/react-query";
import type { WorldViewSource } from "@xom/world-view";
import { useMemo, useRef } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

export function useWorldViewSource(model: WorldModel, connectionLost = false): WorldViewSource {
  const settings = useQuery({ queryKey: ["me", "settings"], queryFn: api.settings });
  const displayNow = useRef(settings.data?.display);
  displayNow.current = settings.data?.display;
  const lostNow = useRef(connectionLost);
  lostNow.current = connectionLost;
  return useMemo(
    () =>
      worldViewSource(
        model,
        () => displayNow.current,
        () => lostNow.current,
      ),
    [model],
  );
}
