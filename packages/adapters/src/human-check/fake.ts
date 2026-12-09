import type { HumanCheck } from "@xom/core/ports/human-check";

export class FakeHumanCheck implements HumanCheck {
  async verify(): Promise<boolean> {
    return true;
  }
}
