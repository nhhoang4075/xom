import { z } from "zod";
import { useStoredState } from "#src/hooks/use-stored-state.ts";

const HIDDEN_SCHEMA = z.boolean();

export function useHudHidden(): [boolean, (hidden: boolean) => void] {
  return useStoredState("xom.hud.hidden", HIDDEN_SCHEMA, false);
}
