import { Controller, Get, Header, Inject, VERSION_NEUTRAL, Version } from "@nestjs/common";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { TOKEN_SIGNER } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class JwksController {
  constructor(@Inject(TOKEN_SIGNER) private signer: TokenSigner) {}

  @Get(".well-known/jwks.json")
  @Version(VERSION_NEUTRAL)
  @Header("Cache-Control", "public, max-age=3600")
  async jwks() {
    return contract("getJwks").response({ keys: await this.signer.publicKeys() });
  }
}
