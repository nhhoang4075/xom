import { Id } from "@xom/protocol";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecordingStage } from "./_components/recording-stage.tsx";

export const metadata: Metadata = {
  title: "Trang ghi",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
  other: { google: "notranslate" },
};

export default async function RecordingLayoutPage({
  searchParams,
}: {
  searchParams: Promise<{ recordingId?: string | string[] }>;
}) {
  const { recordingId } = await searchParams;
  if (!Id.safeParse(recordingId).success) notFound();
  return <RecordingStage />;
}
