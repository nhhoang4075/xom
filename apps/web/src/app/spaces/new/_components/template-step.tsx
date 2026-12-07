import { Badge, Button, Card, Icon } from "@xom/ui";
import { Check } from "lucide-react";
import { MapArt } from "#src/components/map-art.tsx";
import page from "#src/components/page.module.css";
import { SOON_LABEL } from "#src/components/soon.tsx";
import styles from "./template-step.module.css";
import { SPACE_TEMPLATES } from "./templates.ts";

export function TemplateStep({
  selected,
  onSelect,
  onCancel,
  onNext,
}: {
  selected: string;
  onSelect: (templateKey: string) => void;
  onCancel: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <fieldset className={styles.grid} aria-label="Mẫu xóm">
        {SPACE_TEMPLATES.map((template) => (
          <Card
            key={template.templateKey}
            padding="none"
            className={styles.card}
            data-selected={selected === template.templateKey}
          >
            <label className={styles.option} data-available={template.available}>
              <input
                type="radio"
                name="template"
                className={styles.radio}
                disabled={!template.available}
                checked={selected === template.templateKey}
                onChange={() => onSelect(template.templateKey)}
              />
              <MapArt height={150} {...template.art} />
              {selected === template.templateKey ? (
                <span className={styles.check}>
                  <Icon icon={Check} size={16} />
                </span>
              ) : null}
              <span className={styles.body}>
                <span className={styles.name}>
                  {template.name}
                  {template.available ? null : <Badge>{SOON_LABEL}</Badge>}
                </span>
                <span className={page.stack}>
                  <span className={page.eyebrow}>Hợp với</span>
                  <span className={page.small}>{template.suits}</span>
                </span>
                <span className={page.stack}>
                  <span className={page.eyebrow}>{template.rooms.length} phòng</span>
                  <span className={styles.rooms}>
                    {template.rooms.map((room) => (
                      <Badge key={room}>{room}</Badge>
                    ))}
                  </span>
                </span>
                <span className={`${page.subtle} ${styles.size}`}>{template.size}</span>
              </span>
            </label>
          </Card>
        ))}
      </fieldset>
      <div className={page.between}>
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button variant="primary" onClick={onNext}>
          Tiếp tục
        </Button>
      </div>
    </>
  );
}
