import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DesignCatalog } from "./_components/design-catalog.tsx";

export const metadata: Metadata = {
  title: "Danh mục thiết kế · Xóm",
};

export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignCatalog />;
}
