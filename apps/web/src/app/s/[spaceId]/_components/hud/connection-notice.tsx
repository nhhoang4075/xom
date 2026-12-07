import { Icon } from "@xom/ui";
import { WifiOff } from "lucide-react";
import styles from "./connection-notice.module.css";

export function ConnectionNotice({ text }: { text: string }) {
  return (
    <div className={styles.band} role="status">
      <Icon icon={WifiOff} size={16} />
      {text}
    </div>
  );
}
