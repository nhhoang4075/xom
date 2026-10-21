/**
 * Public key Ed25519 dạng JWK, đúng một phần tử `keys` của `GET /.well-known/jwks.json` (spec/05 §2).
 */
export interface PublicJwk {
  kty: "OKP";
  crv: "Ed25519";
  /** Public key, base64url. */
  x: string;
  /** Mã khoá; JWT ghi `kid` này ở header để bên kiểm chọn đúng khoá khi xoay. */
  kid: string;
  alg: "EdDSA";
  use: "sig";
}

/** Kết quả kiểm một token: claim nếu hợp lệ, hoặc lý do hỏng (`expired` để client biết cần refresh). */
export type TokenCheck =
  | { ok: true; claims: Record<string, unknown> }
  | { ok: false; reason: "expired" | "invalid" };

/**
 * Port ký token không trạng thái: JWT ký EdDSA (Ed25519) có `iss`, `aud`, `iat`, `exp` và `kid` ở header (spec/05 §2).
 * Dùng cho AccessToken (`aud: "xom"`) và các token ngắn hạn khác của server (mỗi loại một `aud` riêng nên không dùng lẫn được).
 * Không dùng cho bí mật dùng một lần (những thứ đó là chuỗi ngẫu nhiên, DB lưu băm).
 */
export interface TokenSigner {
  /** Ký `claims` bằng khoá hiện tại; thêm `iss`, `aud` = `audience`, `iat` = giờ của signer, `exp` = `iat` + `ttlSeconds`. */
  sign(claims: Record<string, unknown>, opts: { audience: string; ttlSeconds: number }): Promise<string>;
  /** Kiểm chữ ký (theo `kid`), `alg`, `iss`, `aud` = `audience` và hạn; không ném lỗi. */
  verify(token: string, audience: string): Promise<TokenCheck>;
  /** Mọi public key đang nhận (khoá hiện tại và khoá cũ còn kiểm), để trả ở JWKS. */
  publicKeys(): Promise<PublicJwk[]>;
}
