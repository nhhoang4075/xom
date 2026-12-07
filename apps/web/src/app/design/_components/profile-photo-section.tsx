import { ProfilePhoto, type ProfilePhotoSize, ProfilePhotoStack } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const SIZES: ProfilePhotoSize[] = [20, 24, 32, 40, 64, 96];
const NAMES = ["An", "Bình", "Chi", "Dũng", "Hà", "Khoa", "Lan", "Minh"];
const PEOPLE = NAMES.map((name, index) => ({ userId: `demo-${index}`, name }));

export function ProfilePhotoSection() {
  return (
    <CatalogSection
      id="profile-photo"
      title="Ảnh đại diện"
      description="Không có ảnh thì hiện chữ đầu trên một trong 8 màu."
    >
      <div className="catalog-stack">
        <DemoRow label="Cỡ">
          {SIZES.map((size) => (
            <ProfilePhoto key={size} userId="demo-0" name="An" size={size} />
          ))}
        </DemoRow>
        <DemoRow label="8 màu">
          {PEOPLE.map((person) => (
            <ProfilePhoto key={person.userId} {...person} />
          ))}
        </DemoRow>
        <DemoRow label="Trạng thái">
          <ProfilePhoto userId="demo-0" name="An" presence="online" />
          <ProfilePhoto userId="demo-1" name="Bình" presence="away" />
          <ProfilePhoto userId="demo-2" name="Chi" presence="busy" />
          <ProfilePhoto userId="demo-3" name="Dũng" presence="offline" />
          <ProfilePhoto userId="demo-4" name="Hà" presence="online" activity="focusing" />
        </DemoRow>
        <DemoRow label="Nhóm chồng">
          <ProfilePhotoStack people={PEOPLE.slice(0, 5)} />
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
