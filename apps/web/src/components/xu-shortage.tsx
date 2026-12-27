import { XuCoin } from "#src/components/xu-coin.tsx";
import { formatCoins } from "#src/lib/look/coins.ts";

export function XuShortage({ short }: { short: number }) {
  return (
    <>
      Thiếu {formatCoins(short)} <XuCoin size={14} />
      <span className="xom-visually-hidden">Xu</span>
    </>
  );
}
