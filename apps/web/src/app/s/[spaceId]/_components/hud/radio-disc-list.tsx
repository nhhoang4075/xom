import type { RadioDiscCatalog } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Check } from "lucide-react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import styles from "./radio-disc-shop.module.css";

type Catalog = ReturnType<typeof RadioDiscCatalog.parse>;
type Disc = Catalog["discs"][number];

export function RadioDiscList({
  catalog,
  preview,
  buying,
  onListen,
  onAdd,
  adding,
  onBuy,
}: {
  catalog: Catalog;
  preview: string | null;
  buying: boolean;
  onListen: (disc: Disc) => void;
  adding: string | null;
  onAdd: (disc: Disc) => void;
  onBuy: (disc: Disc) => void;
}) {
  return (
    <ul className={styles.list}>
      {catalog.discs.map((disc) => {
        const playing = preview === disc.discId;
        const action = disc.owned ? (playing ? "Dừng phát" : "Phát") : playing ? "Dừng nghe thử" : "Nghe thử";
        return (
          <li key={disc.discId} className={styles.disc} data-playing={playing || undefined}>
            <div className={styles.track}>
              <Button
                variant="icon"
                shape="pill"
                size="lg"
                className={styles.record}
                aria-label={`${action} ${disc.title}`}
                tooltip={action}
                aria-pressed={playing}
                onClick={() => onListen(disc)}
              >
                <span className={styles.vinyl} aria-hidden="true" />
              </Button>
              <div className={styles.metadata}>
                <strong>{disc.title}</strong>
                <span>{disc.artist}</span>
              </div>
            </div>
            <div className={styles.actions}>
              {disc.owned ? (
                <span className={styles.owned}>
                  <Icon icon={Check} size={16} />
                  {disc.inPlaylist ? "Đã có trong Radio" : "Đã sở hữu"}
                </span>
              ) : (
                <span className={styles.price}>
                  <XuCoin />
                  {`${disc.price} Xu`}
                </span>
              )}
              {catalog.canPurchase && disc.owned && !disc.inPlaylist ? (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Thêm ${disc.title} vào Radio`}
                  aria-disabled={adding !== null}
                  loading={adding === disc.discId}
                  onClick={() => onAdd(disc)}
                >
                  Thêm vào Radio
                </Button>
              ) : null}
              {catalog.canPurchase && !disc.owned ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={buying || adding !== null}
                  aria-label={`Mua ${disc.title}`}
                  onClick={() => onBuy(disc)}
                >
                  Mua
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
