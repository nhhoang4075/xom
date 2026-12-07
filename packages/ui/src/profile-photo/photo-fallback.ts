export const PHOTO_COLOR_COUNT = 8;
export const PHOTO_STACK_MAX = 3;

export function photoInitial(name: string): string {
  const [first] = name.trim().normalize("NFC");
  return first ? first.toLocaleUpperCase("vi") : "?";
}

export function photoColor(userId: string): number {
  let hash = 0;
  for (let index = 0; index < userId.length; index++) {
    hash = (hash << 5) - hash + userId.charCodeAt(index);
    hash |= 0;
  }
  return (Math.abs(hash) % PHOTO_COLOR_COUNT) + 1;
}

export function stackPhotos<Person>(people: readonly Person[]): { shown: Person[]; hidden: number } {
  return {
    shown: people.slice(0, PHOTO_STACK_MAX),
    hidden: Math.max(0, people.length - PHOTO_STACK_MAX),
  };
}
