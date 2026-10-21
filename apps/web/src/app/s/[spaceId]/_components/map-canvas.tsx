"use client";

/**
 * Plain <canvas> map for Đợt 1: walls, zone rectangles (with lock state), avatars as dots with name labels.
 * Sprites/Phaser come later in packages/world-view. Reads the WorldModel on every animation frame.
 */
import { TEST_MAP_DATA } from "@xom/core/sim";
import { useEffect, useRef } from "react";
import { positionAt, type WorldModel } from "#src/lib/world/model.ts";

const TILE = 32;
const MAP = TEST_MAP_DATA;
const W = MAP.width * TILE;
const H = MAP.height * TILE;
const DOT_R = 10;
const FACING = { down: [0, 1], left: [-1, 0], right: [1, 0], up: [0, -1] } as const;

/** Bảng màu lấy từ biến CSS `--xom-color-*` của giao diện (đọc lại định kỳ để theo sáng/tối). */
interface Theme {
  floor: string;
  wall: string;
  grid: string;
  text: string;
  zone: string;
  zoneLocked: string;
  zonePrivate: string;
  area: string;
  self: string;
  other: string;
}

function readTheme(): Theme {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    floor: v("--xom-color-surface", "#fff"),
    wall: v("--xom-color-text-muted", "#5a5a64"),
    grid: v("--xom-color-border", "#e6e6e9"),
    text: v("--xom-color-text", "#141417"),
    zone: v("--xom-color-accent", "#3d53d3"),
    zoneLocked: v("--xom-color-lock", "#b04520"),
    zonePrivate: v("--xom-color-role-guest", "#5a5a64"),
    area: v("--xom-color-warning", "#d9940a"),
    self: v("--xom-color-accent", "#3d53d3"),
    other: v("--xom-color-success", "#188a49"),
  };
}

/** Sắc độ (0-359) ổn định tính từ userId, để mỗi người có màu chấm riêng. */
function hueOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

/**
 * Bản đồ xóm vẽ bằng `<canvas>` thường cho đợt 1: sàn có lưới, khu chưa mở, phòng (zone) kèm trạng thái khoá, tường, avatar là chấm có tên và chấm nhỏ chỉ hướng nhìn.
 * Đọc `WorldModel` ở mỗi khung hình (không qua state React). Sprite và Phaser sẽ thay bằng `packages/world-view` sau.
 */
export function MapCanvas({
  model,
  spaceName,
  canvasRef,
}: {
  model: WorldModel;
  spaceName?: string | undefined;
  canvasRef?: React.RefObject<HTMLCanvasElement | null> | undefined;
}) {
  const innerRef = useRef<HTMLCanvasElement>(null);
  const ref = canvasRef ?? innerRef;

  // biome-ignore lint/correctness/useExhaustiveDependencies: canvas ref is attached on mount
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let theme = readTheme();
    let frame = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (frame++ % 120 === 0) theme = readTheme();
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      const scale = Math.min(cw / W, ch / H);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      ctx.translate((cw - W * scale) / 2, (ch - H * scale) / 2);
      ctx.scale(scale, scale);

      // floor + grid
      ctx.fillStyle = theme.floor;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1 / scale;
      ctx.beginPath();
      for (let x = 0; x <= MAP.width; x++) {
        ctx.moveTo(x * TILE, 0);
        ctx.lineTo(x * TILE, H);
      }
      for (let y = 0; y <= MAP.height; y++) {
        ctx.moveTo(0, y * TILE);
        ctx.lineTo(W, y * TILE);
      }
      ctx.stroke();

      // locked areas (construction site)
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = theme.area;
      for (const a of MAP.areas) {
        if (a.unlocked) continue;
        ctx.fillRect(a.bounds.tx * TILE, a.bounds.ty * TILE, a.bounds.tw * TILE, a.bounds.th * TILE);
      }
      ctx.globalAlpha = 1;

      // zones
      ctx.font = "12px system-ui, sans-serif";
      ctx.textBaseline = "top";
      const live = new Map([...model.zones.values()].map((z) => [z.mapKey, z]));
      for (const z of MAP.zones) {
        const s = live.get(z.mapKey);
        const locked = s?.locked ?? false;
        const color = locked ? theme.zoneLocked : s?.privacy === "private" ? theme.zonePrivate : theme.zone;
        const { tx, ty, tw, th } = z.rect;
        ctx.globalAlpha = locked ? 0.2 : 0.1;
        ctx.fillStyle = color;
        ctx.fillRect(tx * TILE, ty * TILE, tw * TILE, th * TILE);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash(locked ? [] : [6, 4]);
        ctx.strokeRect(tx * TILE, ty * TILE, tw * TILE, th * TILE);
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.fillText(`${s?.name ?? z.name}${locked ? " · đã khoá" : ""}`, tx * TILE + 6, ty * TILE + 4);
      }

      // walls
      ctx.fillStyle = theme.wall;
      MAP.rows.forEach((row, ty) => {
        for (let tx = 0; tx < row.length; tx++)
          if (row[tx] === "#") ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      });

      // avatars (self last so it stays on top)
      const now = performance.now();
      const list = [...model.avatars.values()].sort(
        (a, b) => Number(a.shortId === model.selfShortId) - Number(b.shortId === model.selfShortId),
      );
      ctx.textAlign = "center";
      for (const a of list) {
        const { x, y } = positionAt(a, now);
        const isSelf = a.shortId === model.selfShortId;
        ctx.fillStyle = `hsl(${hueOf(a.userId)} 65% 50%)`;
        ctx.beginPath();
        ctx.arc(x, y, DOT_R, 0, Math.PI * 2);
        ctx.fill();
        if (isSelf) {
          ctx.strokeStyle = theme.self;
          ctx.lineWidth = 3 / scale;
          ctx.stroke();
        }
        // facing tick
        const f = FACING[a.dir];
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x + f[0] * 5, y + f[1] * 5, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = theme.text;
        ctx.textBaseline = "bottom";
        ctx.fillText(a.displayName, x, y - DOT_R - 3);
      }
      ctx.textAlign = "start";
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [model]);

  const zoneList = [...model.zones.values()];
  const avatarList = [...model.avatars.values()];

  return (
    <>
      {/* biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: spec/10-ui.md §7.1 defines role application on map canvas */}
      <canvas
        ref={ref}
        tabIndex={0}
        role="application"
        aria-label={`Bản đồ xóm ${spaceName ?? ""}`.trim() || "Bản đồ xóm"}
      />
      <section className="sr-only" aria-label="Nội dung thay thế của bản đồ">
        <h3>Các phòng trong xóm</h3>
        <ul>
          {zoneList.map((z) => (
            <li key={z.zoneId}>
              {z.name} {z.locked ? "(đã khoá)" : ""}
            </li>
          ))}
        </ul>
        <h3>Người đang có mặt</h3>
        <ul>
          {avatarList.map((a) => (
            <li key={a.userId}>{a.displayName}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
