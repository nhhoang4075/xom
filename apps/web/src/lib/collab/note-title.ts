export function noteTitle(note: {
  roomName: string | undefined;
  isMinutes: boolean;
  eventTitle: string | null;
}): string {
  const kind = note.isMinutes ? "Biên bản" : "Ghi chú";
  const place = note.isMinutes ? note.eventTitle : note.roomName;
  return place ? `${kind} · ${place}` : kind;
}
