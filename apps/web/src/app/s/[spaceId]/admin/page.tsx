import type { Metadata } from "next";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import { SpaceAdmin } from "./_components/space-admin.tsx";

export const metadata: Metadata = { title: "Quản trị xóm | Xóm" };

export default async function SpaceAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ spaceId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ spaceId }, { tab }] = await Promise.all([params, searchParams]);

  return (
    <OutsideFrame>
      <SpaceAdmin spaceId={spaceId} tab={tab} />
    </OutsideFrame>
  );
}
