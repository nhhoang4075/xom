import styles from "./map-art.module.css";

export type MapTone = "wood" | "cream" | "blue" | "violet" | "gold" | "green" | "rose" | "aqua" | "table";
export type PersonTone = "accent" | "coin" | "violet" | "green" | "red";

export type MapRoom = readonly [x: number, y: number, width: number, height: number, tone: MapTone];
export type MapPerson = readonly [x: number, y: number, tone: PersonTone];
export type MapLabel = readonly [x: number, y: number, text: string];

export type MapArtProps = {
  rooms: readonly MapRoom[];
  people: readonly MapPerson[];
  labels?: readonly MapLabel[];
  size?: "thumb" | "hero";
  height: number;
};

export function MapArt({ rooms, people, labels = [], size = "thumb", height }: MapArtProps) {
  return (
    <div className={styles.map} data-size={size} style={{ height }} aria-hidden="true">
      {rooms.map(([x, y, width, roomHeight, tone]) => (
        <i
          key={`${x}-${y}-${tone}`}
          className={styles.room}
          data-tone={tone}
          style={{ left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${roomHeight}%` }}
        />
      ))}
      {labels.map(([x, y, text]) => (
        <span key={text} className={styles.label} style={{ left: `${x}%`, top: `${y}%` }}>
          {text}
        </span>
      ))}
      {people.map(([x, y, tone]) => (
        <b
          key={`${x}-${y}`}
          className={styles.person}
          data-tone={tone}
          style={{ left: `${x}%`, top: `${y}%` }}
        />
      ))}
    </div>
  );
}
