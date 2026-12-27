import { Scissors, Shirt, Smile } from "lucide-react";

const HAIR = { value: "hair", label: "Tóc", icon: Scissors } as const;
const OUTFIT = { value: "outfit", label: "Trang phục", icon: Shirt } as const;

export const ALL_LAYERS = [{ value: "body", label: "Tông da", icon: Smile }, HAIR, OUTFIT] as const;
export const PAID_LAYERS = [HAIR, OUTFIT] as const;
