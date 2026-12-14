"use client";

import { PurchaseRadioDiscResponse, RadioDiscAudio, RadioDiscCatalog } from "@xom/protocol";
import { Button, Dialog, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Disc3, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { request, seg } from "#src/lib/api/client.ts";
import { RadioDiscList } from "./radio-disc-list.tsx";
import styles from "./radio-disc-shop.module.css";

type Catalog = ReturnType<typeof RadioDiscCatalog.parse>;
type Disc = Catalog["discs"][number];

function message(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra. Hãy thử lại.";
}

export function RadioDiscShop({ spaceId, embedded = false }: { spaceId: string; embedded?: boolean }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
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
    setLoading(true);
    try {
      const data = RadioDiscCatalog.parse(await request("GET", base));
      if (live.current && current === catalogRequest.current) setCatalog(data);
    } catch (cause) {
      if (live.current && current === catalogRequest.current) setError(message(cause));
    } finally {
      if (live.current && current === catalogRequest.current) setLoading(false);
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

  function refresh() {
    setError("");
    setNotice("");
    void load();
  }

  return (
    <section className={styles.shop} data-embedded={embedded || undefined} aria-label="Đĩa nhạc">
      {!embedded ? (
        <div className={styles.heading}>
          <Icon icon={Disc3} size={16} />
          <h3>Đĩa nhạc</h3>
        </div>
      ) : null}
      <div className={styles.content} aria-busy={loading}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className={styles.owned} role="status">
            {notice}
          </p>
        ) : null}
        {!catalog ? (
          error ? (
            <Button onClick={refresh}>Thử lại</Button>
          ) : (
            <div className={styles.list} role="status" aria-label="Đang tải đĩa nhạc">
              <Skeleton variant="card" />
              <Skeleton variant="card" />
              <Skeleton variant="card" />
            </div>
          )
        ) : catalog.discs.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              illustration={<span className={styles.radio} />}
              message="Chưa có đĩa nhạc mở bán"
              action={{ label: "Tải lại", onClick: refresh, loading }}
            />
          </div>
        ) : (
          <>
            <div className={styles.hint}>
              <span>Nghe thử trước khi mua</span>
              <Button
                variant="icon"
                size="sm"
                aria-label="Tải lại đĩa nhạc"
                disabled={loading}
                onClick={refresh}
              >
                <Icon icon={RefreshCw} size={16} />
              </Button>
            </div>
            <RadioDiscList
              catalog={catalog}
              preview={preview}
              buying={buying}
              onListen={(disc) => void listen(disc)}
              onBuy={(disc) => {
                stopPreview();
                purchaseKey.current = crypto.randomUUID();
                setSelection(disc);
                setNotice("");
                setError("");
              }}
            />
          </>
        )}
      </div>
      <div className={styles.fund}>
        <XuCoin />
        <span>Đĩa mua bằng quỹ xóm thuộc về cả xóm.</span>
      </div>
      {selection ? (
        <Dialog
          title="Xác nhận mua đĩa"
          open
          onOpenChange={(open) => {
            if (!open && !buying) setSelection(null);
          }}
          actions={
            <>
              <Button disabled={buying} onClick={() => setSelection(null)}>
                Huỷ
              </Button>
              <Button variant="primary" loading={buying} onClick={() => void buy()}>
                Xác nhận mua
              </Button>
            </>
          }
        >
          <p className={styles.confirm}>
            Dùng <strong>{selection.price} Xu</strong> từ quỹ xóm để mua “{selection.title}”?
          </p>
        </Dialog>
      ) : null}
    </section>
  );
}
