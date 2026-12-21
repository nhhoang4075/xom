import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecordingLayoutStage } from "./_components/recording-layout-stage.tsx";

export const metadata: Metadata = {
  title: "Bố cục ghi hình · Xóm",
};

export default function RecordingLayoutPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <RecordingLayoutStage />;
}
