import { useContext } from "react";
import { MediaContext, type MediaContextValue } from "#src/providers/media-context.ts";

export function useMedia(): MediaContextValue {
  const value = useContext(MediaContext);
  if (!value) throw new Error("useMedia needs a MediaProvider above it");
  return value;
}
