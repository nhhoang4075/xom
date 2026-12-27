import { Badge, Button, Card, Icon } from "@xom/ui";
import { ArrowRight, Building2, GraduationCap, House, Users } from "lucide-react";
import page from "#src/components/page.module.css";
import { SOON_LABEL } from "#src/components/soon.tsx";
import styles from "./template-step.module.css";
import { SPACE_TEMPLATES } from "./templates.ts";

const icons = { team_office: Building2, club_house: Users, class_hall: GraduationCap, cozy_house: House };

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
              <span className={styles.icon}>
                <Icon icon={icons[template.templateKey]} size={20} />
              </span>
              <span className={styles.body}>
                <span className={styles.name}>{template.name}</span>
                <span className={page.subtle}>Hợp với {template.suits.toLocaleLowerCase("vi")}</span>
              </span>
              {template.available ? null : <Badge>{SOON_LABEL}</Badge>}
              {template.available && (
                <span className={styles.rooms}>
                  {template.rooms.map((room) => (
                    <Badge key={room}>{room}</Badge>
                  ))}
                </span>
              )}
            </label>
          </Card>
        ))}
      </fieldset>
      <div className={page.between}>
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button variant="primary" onClick={onNext}>
          Tiếp tục <Icon icon={ArrowRight} size={16} />
        </Button>
      </div>
    </>
  );
}
