import { Check } from "lucide-react";
import { type ComponentType, Fragment, type ReactNode } from "react";
import { Icon } from "#src/icon/icon.tsx";
import { groupMenuItems, type MenuItem } from "./menu-items.ts";

type ItemComponent = ComponentType<{
  className?: string;
  disabled?: boolean;
  onSelect?: () => void;
  textValue?: string;
  "data-danger"?: "";
  children?: ReactNode;
}>;

export type MenuEntriesProps = {
  items: readonly MenuItem[];
  Item: ItemComponent;
  Separator: ComponentType<{ className?: string }>;
};

export function MenuEntries({ items, Item, Separator }: MenuEntriesProps) {
  const { regular, danger } = groupMenuItems(items);
  const entry = (item: MenuItem) => (
    <Item
      key={item.key}
      className="xom-menu-item"
      disabled={item.disabled}
      onSelect={item.onSelect}
      textValue={item.label}
      data-danger={item.danger ? "" : undefined}
    >
      {item.icon ? <Icon icon={item.icon} size={20} /> : null}
      <span className="xom-menu-label">{item.label}</span>
      {item.checked ? (
        <span className="xom-menu-check">
          <Icon icon={Check} size={16} />
        </span>
      ) : null}
      {item.shortcut ? <kbd className="xom-menu-shortcut">{item.shortcut}</kbd> : null}
    </Item>
  );

  const plain = regular.filter((item) => !item.group);
  const groups = [...new Set(regular.flatMap((item) => (item.group ? [item.group] : [])))];

  return (
    <>
      {plain.map(entry)}
      {groups.map((group) => (
        <Fragment key={group}>
          {plain.length > 0 ? <Separator className="xom-menu-separator" /> : null}
          <div className="xom-menu-heading" role="presentation">
            {group}
          </div>
          {regular.filter((item) => item.group === group).map(entry)}
        </Fragment>
      ))}
      {regular.length > 0 && danger.length > 0 ? <Separator className="xom-menu-separator" /> : null}
      {danger.map(entry)}
    </>
  );
}
