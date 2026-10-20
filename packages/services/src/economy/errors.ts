/** Lỗi: số dư ví không đủ để trừ (mã `INSUFFICIENT_FUNDS`); mang `balance` và `price`. */
export class InsufficientFundsError extends Error {
  readonly code = "INSUFFICIENT_FUNDS";
  constructor(
    readonly balance: number,
    readonly price: number,
  ) {
    super(`balance ${balance} < price ${price}`);
  }
}

/**
 * Lỗi: món không bán được (không có, không phải `furniture`, không có giá hoặc đã ngừng bán); mã `NOT_FOR_SALE`.
 */
export class NotForSaleError extends Error {
  readonly code = "NOT_FOR_SALE";
}
