import { expect, test } from "bun:test";
import { LEDGER_REASONS } from "@xom/protocol/enums";
import { ledgerReasonLabel } from "#src/lib/wallet/ledger-reason-label.ts";

test("every ledger reason has a non-empty label", () => {
  for (const reason of LEDGER_REASONS) expect(ledgerReasonLabel(reason).length).toBeGreaterThan(0);
});
