import { Card } from "@xom/ui";

export function ConnectionNotice({ text, tone }: { text: string; tone: "warning" | "danger" }) {
  return (
    <Card padding="none" className="hud-card hud-status" data-tone={tone} role="status">
      {text}
    </Card>
  );
}
