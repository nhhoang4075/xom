"use client";

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "#src/button/button.tsx";
import { Icon } from "#src/icon/icon.tsx";
import "./lightbox.css";

export type LightboxProps = {
  src: string;
  alt: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  closeLabel?: string;
};

export function Lightbox({ src, alt, open, onOpenChange, closeLabel = "Đóng" }: LightboxProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="xom-lightbox-scrim" />
        <DialogPrimitive.Content
          className="xom-lightbox"
          aria-describedby={undefined}
          onClick={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <DialogPrimitive.Title className="xom-visually-hidden">{alt}</DialogPrimitive.Title>
          <img className="xom-lightbox-image" src={src} alt={alt} referrerPolicy="no-referrer" />
          <DialogPrimitive.Close asChild>
            <Button
              type="button"
              variant="icon"
              size="lg"
              shape="pill"
              aria-label={closeLabel}
              className="xom-lightbox-close"
            >
              <Icon icon={X} />
            </Button>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
