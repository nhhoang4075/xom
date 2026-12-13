const FORMAT = new Intl.NumberFormat("vi-VN");

export function formatCoins(amount: number): string {
  return FORMAT.format(amount);
}

export function coinsShort(balance: number, price: number): number {
  return Math.max(0, price - balance);
}
