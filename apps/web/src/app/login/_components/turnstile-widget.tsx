"use client";

import { Button } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import styles from "./turnstile-widget.module.css";

const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileOptions = {
  sitekey: string;
  appearance: "interaction-only";
  theme: "auto";
  callback: (token: string) => void;
  "error-callback": () => void;
  "expired-callback": () => void;
  "timeout-callback": () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptRequest: Promise<TurnstileApi> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptRequest) return scriptRequest;

  const request = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.addEventListener(
      "load",
      () => {
        if (window.turnstile) resolve(window.turnstile);
        else {
          script.remove();
          reject(new Error("Turnstile API was not available after loading"));
        }
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => {
        script.remove();
        reject(new Error("Turnstile script failed to load"));
      },
      { once: true },
    );
    document.head.append(script);
  });
  const sharedRequest = request.catch((error: unknown) => {
    scriptRequest = null;
    throw error;
  });
  scriptRequest = sharedRequest;

  return sharedRequest;
}

export function TurnstileWidget({
  siteKey,
  resetVersion,
  onTokenChange,
  onRetry,
}: {
  siteKey: string;
  resetVersion: number;
  onTokenChange: (token: string | null) => void;
  onRetry: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<TurnstileApi | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let turnstile: TurnstileApi | null = null;
    let widgetId: string | null = null;

    async function mountWidget() {
      try {
        turnstile = await loadTurnstileScript();
        if (cancelled || !containerRef.current) return;

        apiRef.current = turnstile;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          appearance: "interaction-only",
          theme: "auto",
          callback: (token) => {
            if (cancelled) return;
            setFailed(false);
            onTokenChange(token);
          },
          "error-callback": () => {
            if (cancelled) return;
            onTokenChange(null);
            setFailed(true);
          },
          "expired-callback": () => {
            if (cancelled || !widgetId || !turnstile) return;
            onTokenChange(null);
            try {
              turnstile.reset(widgetId);
            } catch {
              setFailed(true);
            }
          },
          "timeout-callback": () => {
            if (cancelled) return;
            onTokenChange(null);
            setFailed(true);
          },
        });
        widgetIdRef.current = widgetId;
      } catch {
        if (cancelled) return;
        onTokenChange(null);
        setFailed(true);
      }
    }

    void mountWidget();

    return () => {
      cancelled = true;
      if (turnstile && widgetId) turnstile.remove(widgetId);
      if (apiRef.current === turnstile) apiRef.current = null;
      if (widgetIdRef.current === widgetId) widgetIdRef.current = null;
    };
  }, [onTokenChange, siteKey]);

  useEffect(() => {
    if (resetVersion === 0) return;
    const turnstile = apiRef.current;
    const widgetId = widgetIdRef.current;
    if (!turnstile || !widgetId) return;

    onTokenChange(null);
    setFailed(false);
    try {
      turnstile.reset(widgetId);
    } catch {
      setFailed(true);
    }
  }, [onTokenChange, resetVersion]);

  function retry() {
    onTokenChange(null);
    onRetry();
  }

  return (
    <>
      <div ref={containerRef} className={styles.widget} />
      {failed ? (
        <div className={styles.failure} role="alert">
          <p className={styles.message}>Xác minh thất bại</p>
          <Button size="sm" variant="secondary" onClick={retry}>
            Thử lại
          </Button>
        </div>
      ) : null}
    </>
  );
}
