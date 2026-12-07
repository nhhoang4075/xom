import { templateMap } from "@xom/core/sim";
import { Badge, Button, Card, Icon } from "@xom/ui";
import { Check, Map as MapIcon } from "lucide-react";
import { MapPreview } from "#src/components/map-preview.tsx";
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
              {template.available ? (
                <MapPreview map={templateMap(template.templateKey)} height={150} />
              ) : (
                <span className={styles.pending} aria-hidden="true">
                  <Icon icon={MapIcon} size={24} />
                </span>
              )}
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
                {template.available ? (
                  <>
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
                  </>
                ) : null}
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
