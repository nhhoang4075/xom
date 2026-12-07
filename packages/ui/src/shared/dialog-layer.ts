"use client";

import { createContext, useContext } from "react";

export const DialogLayerContext = createContext(false);

export function useFloatingLayer(): "dialog" | undefined {
  return useContext(DialogLayerContext) ? "dialog" : undefined;
}
