import { Button, Card, CardTray } from "@xom/ui";
import styles from "./template-step.module.css";
import { SPACE_TEMPLATES } from "./templates.ts";

type TemplateKey = (typeof SPACE_TEMPLATES)[number]["templateKey"];

export function TemplateStep({
  selected,
  onSelect,
  onNext,
}: {
  selected: TemplateKey;
  onSelect: (templateKey: TemplateKey) => void;
  onNext: () => void;
}) {
  return (
    <>
      <CardTray>
        {SPACE_TEMPLATES.map((template) => (
          <Card key={template.templateKey}>
            <label className={styles.option}>
              <input
                type="radio"
                name="template"
                checked={selected === template.templateKey}
                onChange={() => onSelect(template.templateKey)}
              />
              <span className={styles.text}>
                <strong>{template.name}</strong>
                <span className={styles.meta}>Hợp với: {template.suits}</span>
                <span className={styles.meta}>Phòng: {template.rooms.join(", ")}</span>
              </span>
            </label>
          </Card>
        ))}
      </CardTray>
      <div className={styles.actions}>
        <Button variant="primary" onClick={onNext}>
          Tiếp tục
        </Button>
      </div>
    </>
  );
}
