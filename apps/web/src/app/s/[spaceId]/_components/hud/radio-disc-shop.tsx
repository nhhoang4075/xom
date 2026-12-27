"use client";

import type { RadioPlaylist } from "@xom/protocol";
import { PurchaseRadioDiscResponse, RadioDiscAudio, RadioDiscCatalog } from "@xom/protocol";
import { Button, Dialog, EmptyState, Icon, Skeleton, Tabs } from "@xom/ui";
import { RefreshCw, Volume2 } from "lucide-react";
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { VolumeSlider } from "#src/components/volume-slider.tsx";
import { LookEditor } from "#src/components/wearable-shop/look-editor.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { request, seg } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { playDisc } from "#src/lib/media/play-disc.ts";
import { effectiveRadioVolume } from "#src/lib/world/effective-volume.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { RadioDiscList } from "./radio-disc-list.tsx";
import styles from "./radio-disc-shop.module.css";

type Catalog = ReturnType<typeof RadioDiscCatalog.parse>;
type Disc = Catalog["discs"][number];

function message(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra. Hãy thử lại.";
}

type ShopProps = {
  spaceId: string;
  embedded?: boolean;
  visible?: boolean;
  spaceItems?: ReactNode;
  onPlaylistChange?: (playlist: RadioPlaylist) => void;
};

export function RadioDiscShop({ visible = true, spaceItems, ...props }: ShopProps) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const { me } = useAuth();
  if (!visible) return null;
  const discs = <ShopContent {...props} catalog={catalog} setCatalog={setCatalog} />;
  if (props.embedded) return discs;
  return (
    <Tabs
      label="Danh mục cửa hàng"
      className={styles.categories}
      variant="pill"
      items={[
        { value: "items", label: "Đồ vật", disabled: !spaceItems, content: spaceItems },
        { value: "discs", label: "Đĩa nhạc", content: discs },
        {
          value: "wearables",
          label: "Đồ mặc",
          disabled: !me,
          content: me ? <LookEditor saved={me.look} embedded /> : null,
        },
      ]}
    />
  );
}

function ShopContent({
  spaceId,
  embedded = false,
  onPlaylistChange,
  catalog,
  setCatalog,
}: ShopProps & {
  catalog: Catalog | null;
  setCatalog: Dispatch<SetStateAction<Catalog | null>>;
}) {
  const [settings, patchSettings] = useDeviceSettings();
  const level = effectiveRadioVolume(settings) / 100;
  const previewVolume = useRef(level);
  previewVolume.current = level;
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState<Disc | null>(null);
  const [buying, setBuying] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const catalogRequest = useRef(0);
  const live = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const requestedDisc = useRef<string | null>(null);
  const generation = useRef(0);
  const purchaseKey = useRef("");
  const buyingRef = useRef(false);
  const base = `/spaces/${seg(spaceId)}/radio-discs`;

  useEffect(() => {
    if (audio.current) audio.current.volume = level;
  }, [level]);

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
  }, [base, setCatalog]);

  useEffect(() => {
    void load();
  }, [load]);

  function stopPreview() {
    generation.current++;
    audio.current?.pause();
    if (audio.current) audio.current.src = "";
    audio.current = null;
    requestedDisc.current = null;
    setPreview(null);
  }

  async function listen(disc: Disc) {
    const wasSelected = requestedDisc.current === disc.discId;
    stopPreview();
    if (wasSelected) return;
    setError("");
    requestedDisc.current = disc.discId;
    const current = generation.current;
    try {
      const variant = disc.owned ? "stream" : "preview";
      const sources = RadioDiscAudio.parse(await request("GET", `${base}/${seg(disc.discId)}/${variant}`));
      if (generation.current !== current) return;
      const clip = new Audio();
      clip.volume = previewVolume.current;
      audio.current = clip;
      clip.onended = () => {
        if (generation.current === current) stopPreview();
      };
      const failed = () => {
        if (generation.current !== current) return;
        stopPreview();
        setError("Không phát được đĩa nhạc.");
      };
      if (!disc.owned)
        clip.ontimeupdate = () => {
          if (generation.current === current && clip.currentTime * 1000 >= disc.previewDurationMs)
            stopPreview();
        };
      try {
        await playDisc(clip, sources, () => generation.current === current);
      } catch {
        failed();
        return;
      }
      if (generation.current !== current) return;
      clip.onerror = failed;
      setPreview(disc.discId);
    } catch (cause) {
      if (generation.current !== current) return;
      stopPreview();
      setError(message(cause));
    }
  }

  const [adding, setAdding] = useState<string | null>(null);
  const showAdding = useDelayedLoading(adding !== null);
  async function add(disc: Disc) {
    if (adding || buyingRef.current) return;
    setAdding(disc.discId);
    setError("");
    setNotice("");
    try {
      const playlist = await api.addRadioDiscTrack(spaceId, disc.discId);
      if (!live.current) return;
      catalogRequest.current++;
      setLoading(false);
      const added = new Set(playlist.items.flatMap((item) => (item.kind === "disc" ? [item.discId] : [])));
      setCatalog(
        (current) =>
          current && {
            ...current,
            discs: current.discs.map((item) => ({ ...item, inPlaylist: added.has(item.discId) })),
          },
      );
      onPlaylistChange?.(playlist);
    } catch (cause) {
      if (live.current) setError(message(cause));
    } finally {
      if (live.current) setAdding(null);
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
      catalogRequest.current++;
      setLoading(false);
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

  const showPurchase = useDelayedLoading(buying);
  const showLoading = useDelayedLoading(loading && catalog !== null);

  function refresh() {
    if (loading) return;
    setError("");
    setNotice("");
    void load();
  }

  return (
    <section className={styles.shop} data-embedded={embedded || undefined} aria-label="Đĩa nhạc">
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
              illustration={<span className={styles.vinyl} />}
              message="Chưa có đĩa nhạc mở bán"
              action={{ label: "Tải lại", onClick: refresh, loading: showLoading }}
            />
          </div>
        ) : (
          <>
            <div className={styles.volume}>
              <Icon icon={Volume2} size={16} />
              <label htmlFor="shop-master-volume">Âm lượng tổng</label>
              <VolumeSlider
                id="shop-master-volume"
                className={styles.volumeSlider}
                value={settings.masterVolume}
                onChange={(volume) => patchSettings({ masterVolume: volume })}
              />
              <output htmlFor="shop-master-volume">{settings.masterVolume}%</output>
            </div>
            <div className={styles.hint}>
              <span>{catalog.discs.every((disc) => disc.owned) ? "Bấm để nghe" : "Bấm để nghe thử"}</span>
              <Button
                variant="icon"
                size="sm"
                aria-label="Tải lại đĩa nhạc"
                loading={showLoading}
                aria-disabled={loading}
                onClick={refresh}
              >
                <Icon icon={RefreshCw} size={16} />
              </Button>
            </div>
            <RadioDiscList
              catalog={catalog}
              preview={preview}
              buying={showPurchase}
              adding={showAdding ? adding : null}
              onAdd={add}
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
      {selection ? (
        <Dialog
          title="Xác nhận mua đĩa"
          open
          onOpenChange={(open) => {
            if (!open && !buying) setSelection(null);
          }}
          actions={
            <>
              <Button aria-disabled={buying} onClick={() => !buying && setSelection(null)}>
                Huỷ
              </Button>
              <Button
                variant="primary"
                loading={showPurchase}
                aria-disabled={buying}
                onClick={() => void buy()}
              >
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
