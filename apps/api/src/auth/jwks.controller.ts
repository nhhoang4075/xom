import { Controller, Get, Header, Inject, VERSION_NEUTRAL, Version } from "@nestjs/common";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { TOKEN_SIGNER } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

/** JWKS: public key EdDSA để apps/world, apps/collab và service ngôn ngữ khác tự kiểm AccessToken (spec/05 §2). */
@Controller()
export class JwksController {
  constructor(@Inject(TOKEN_SIGNER) private signer: TokenSigner) {}

  /** `GET /.well-known/jwks.json` (không có tiền tố `/v1`): mọi public key đang nhận (`kty: OKP, crv: Ed25519, alg: EdDSA`) theo `kid`; cache 1 giờ. */
  @Get(".well-known/jwks.json")
  @Version(VERSION_NEUTRAL)
  @Header("Cache-Control", "public, max-age=3600")
  async jwks() {
    return contract("getJwks").response({ keys: await this.signer.publicKeys() });
  }
}
