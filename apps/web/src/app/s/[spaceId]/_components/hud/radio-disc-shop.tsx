"use client";

import { PurchaseRadioDiscResponse, RadioDiscAudio, RadioDiscCatalog } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { request, seg } from "#src/lib/api/client.ts";
import styles from "./radio-disc-shop.module.css";

type Catalog = ReturnType<typeof RadioDiscCatalog.parse>;
type Disc = Catalog["discs"][number];

function message(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra. Hãy thử lại.";
}

export function RadioDiscShop({ spaceId }: { spaceId: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [selection, setSelection] = useState<Disc | null>(null);
  const [buying, setBuying] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const catalogRequest = useRef(0);
  const live = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const generation = useRef(0);
  const purchaseKey = useRef("");
  const buyingRef = useRef(false);
  const base = `/spaces/${seg(spaceId)}/radio-discs`;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      generation.current++;
      audio.current?.pause();
      if (audio.current) audio.current.src = "";
      audio.current = null;
    };
  }, []);

  const load = useCallback(async () => {
    const current = ++catalogRequest.current;
    try {
      const data = RadioDiscCatalog.parse(await request("GET", base));
      if (live.current && current === catalogRequest.current) setCatalog(data);
    } catch (cause) {
      if (live.current && current === catalogRequest.current) setError(message(cause));
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  function stopPreview() {
    generation.current++;
    audio.current?.pause();
    if (audio.current) audio.current.src = "";
    audio.current = null;
    setPreview(null);
  }

  async function listen(disc: Disc) {
    const wasSelected = preview === disc.discId;
    stopPreview();
    if (wasSelected) return;
    setError("");
    setPreview(disc.discId);
    const current = generation.current;
    try {
      const { url } = RadioDiscAudio.parse(await request("GET", `${base}/${seg(disc.discId)}/preview`));
      if (generation.current !== current) return;
      const clip = new Audio(url);
      audio.current = clip;
      clip.onended = () => {
        if (generation.current === current) stopPreview();
      };
      clip.onerror = () => {
        if (generation.current !== current) return;
        stopPreview();
        setError("Không phát được đoạn nghe thử.");
      };
      clip.ontimeupdate = () => {
        if (generation.current === current && clip.currentTime * 1000 >= disc.previewDurationMs)
          stopPreview();
      };
      await clip.play();
    } catch (cause) {
      if (generation.current !== current) return;
      stopPreview();
      setError(message(cause));
    }
  }

  async function buy() {
    if (!selection || buyingRef.current) return;
    const { discId, price, title } = selection;
    buyingRef.current = true;
    setBuying(true);
    setError("");
    try {
      const result = PurchaseRadioDiscResponse.parse(
        await request(
          "POST",
          "/radio-disc-purchases",
          { spaceId, discId, confirmedPrice: price },
          {
            headers: { "Idempotency-Key": purchaseKey.current },
          },
        ),
      );
      if (!live.current) return;
      setCatalog(
        (current) =>
          current && {
            ...current,
            discs: current.discs.map((disc) =>
              disc.discId === result.discId ? { ...disc, owned: true } : disc,
            ),
          },
      );
      setNotice(result.alreadyOwned ? `Xóm đã sở hữu “${title}”.` : `Đã mua “${title}” cho xóm.`);
      setSelection(null);
    } catch (cause) {
      if (!live.current) return;
      setError(message(cause));
      setSelection(null);
      void load();
    } finally {
      buyingRef.current = false;
      if (live.current) setBuying(false);
    }
  }

  return (
    <section className={styles.shop} aria-label="Đĩa nhạc">
      <h3>Đĩa nhạc</h3>
      <p>Nghe thử trước khi mua. Đĩa mua bằng quỹ xóm thuộc về cả xóm.</p>
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {!catalog ? (
        error ? (
          <Button
            onClick={() => {
              setError("");
              void load();
            }}
          >
            Thử lại
          </Button>
        ) : (
          <p role="status">Đang tải đĩa nhạc…</p>
        )
      ) : catalog.discs.length === 0 ? (
        <p>Chưa có đĩa nhạc mở bán.</p>
      ) : (
        <ul className={styles.list}>
          {catalog.discs.map((disc) => (
            <li key={disc.discId} className={styles.disc}>
              <strong>{disc.title}</strong>
              <span>
                {disc.artist} · {disc.owned ? "Xóm đã sở hữu" : `${disc.price} Xu`}
              </span>
              <div className={styles.actions}>
                <Button size="sm" onClick={() => void listen(disc)}>
                  {preview === disc.discId ? "Dừng nghe thử" : "Nghe thử"}
                </Button>
                {catalog.canPurchase && !disc.owned ? (
                  <Button
                    size="sm"
                    disabled={buying}
                    onClick={() => {
                      purchaseKey.current = crypto.randomUUID();
                      setSelection(disc);
                      setNotice("");
                      setError("");
                    }}
                  >
                    Mua
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {selection ? (
        <fieldset className={styles.disc}>
          <legend>Xác nhận mua đĩa</legend>
          <p>
            Dùng {selection.price} Xu từ quỹ xóm để mua “{selection.title}”?
          </p>
          <div className={styles.actions}>
            <Button disabled={buying} onClick={() => setSelection(null)}>
              Hủy
            </Button>
            <Button variant="accent" disabled={buying} onClick={() => void buy()}>
              {buying ? "Đang mua…" : "Xác nhận mua"}
            </Button>
          </div>
        </fieldset>
      ) : null}
    </section>
  );
}
