"use client";

import type { Theme } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useEffect, useState } from "react";
import { applyTheme } from "#src/lib/theme.ts";

const OPTIONS: { theme: Theme; label: string }[] = [
  { theme: "system", label: "Theo hệ thống" },
  { theme: "light", label: "Sáng" },
  { theme: "dark", label: "Tối" },
];

function readCurrentTheme(): Theme {
  const attribute = document.documentElement.getAttribute("data-theme");
  return attribute === "light" || attribute === "dark" ? attribute : "system";
}

export function ThemeSwitch() {
  const [current, setCurrent] = useState<Theme>("system");

  useEffect(() => {
    setCurrent(readCurrentTheme());
  }, []);

  const choose = (theme: Theme) => {
    applyTheme(theme);
    setCurrent(theme);
  };

  return (
    <fieldset className="catalog-theme-switch">
      <legend className="catalog-muted">Chủ đề của trang này (chỉ để xem thử, không lưu)</legend>
      {OPTIONS.map(({ theme, label }) => (
        <Button
          key={theme}
          size="sm"
          variant={current === theme ? "accent" : "secondary"}
          aria-pressed={current === theme}
          onClick={() => choose(theme)}
        >
          {label}
        </Button>
      ))}
    </fieldset>
  );
}
