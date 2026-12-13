"use client";

import { useEffect } from "react";

const KEYBOARD_KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export function InputModality() {
  useEffect(() => {
    const root = document.documentElement;
    const usePointer = () => {
      root.dataset.input = "pointer";
    };
    const useKeyboard = (event: KeyboardEvent) => {
      if (KEYBOARD_KEYS.has(event.key)) root.dataset.input = "keyboard";
    };
    root.dataset.input = "pointer";
    document.addEventListener("pointerdown", usePointer, true);
    document.addEventListener("keydown", useKeyboard, true);
    return () => {
      document.removeEventListener("pointerdown", usePointer, true);
      document.removeEventListener("keydown", useKeyboard, true);
      delete root.dataset.input;
    };
  }, []);

  return null;
}
