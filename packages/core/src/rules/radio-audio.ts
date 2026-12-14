export const RADIO_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export const RADIO_TRACK_MIN_MS = 10_000;
export const RADIO_TRACK_MAX_MS = 900_000;

export type RadioAudioMimeType = "audio/mpeg" | "audio/mp4";

const MPEG1_LAYER_3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG2_LAYER_3_KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

function matches(bytes: Uint8Array, offset: number, word: string): boolean {
  return (
    offset >= 0 &&
    offset + word.length <= bytes.length &&
    [...word].every((char, index) => bytes[offset + index] === char.charCodeAt(0))
  );
}

function mp3Start(bytes: Uint8Array): number | null {
  if (!matches(bytes, 0, "ID3")) return 0;
  if (bytes.length < 10 || ![2, 3, 4].includes(bytes[3] ?? 0)) return null;
  const size = bytes.subarray(6, 10);
  if (size.some((part) => part >= 128)) return null;
  const footer = bytes[3] === 4 && ((bytes[5] ?? 0) & 16) !== 0 ? 10 : 0;
  return 10 + footer + size.reduce((sum, part) => sum * 128 + part, 0);
}

function mp3Frame(view: DataView, offset: number) {
  if (offset + 4 > view.byteLength) return null;
  const bits = view.getUint32(offset);
  if (bits >>> 21 !== 0x7ff || ((bits >>> 17) & 3) !== 1) return null;
  const version = (bits >>> 19) & 3;
  const frequencyIndex = (bits >>> 10) & 3;
  if (version === 1 || frequencyIndex === 3) return null;
  const mpeg1 = version === 3;
  const baseFrequency = [44_100, 48_000, 32_000][frequencyIndex];
  if (!baseFrequency) return null;
  const frequency = baseFrequency / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const table = mpeg1 ? MPEG1_LAYER_3_KBPS : MPEG2_LAYER_3_KBPS;
  const bitrate = table[(bits >>> 12) & 15];
  if (!bitrate) return null;
  const size = Math.floor(((mpeg1 ? 144_000 : 72_000) * bitrate) / frequency) + ((bits >>> 9) & 1);
  const mono = ((bits >>> 6) & 3) === 3;
  const crc = ((bits >>> 16) & 1) === 0 ? 2 : 0;
  const sideInfo = mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17;
  return {
    frequency,
    version,
    size,
    samples: mpeg1 ? 1152 : 576,
    sideInfo,
    crc,
  };
}

function mp3Duration(bytes: Uint8Array, view: DataView, objectSize: number): number | null {
  const start = mp3Start(bytes);
  if (start === null) return null;
  const first = mp3Frame(view, start);
  if (!first || first.size < 4) return null;
  const second = mp3Frame(view, start + first.size);
  if (!second || second.frequency !== first.frequency || second.version !== first.version) return null;
  if (start + first.size + second.size > objectSize) return null;

  if (bytes.length < objectSize) {
    const meta = start + 4 + first.crc + first.sideInfo;
    const frameEnd = start + first.size;
    const vbri = start + 4 + 32;
    let count = 0;
    if (
      meta + 12 <= Math.min(view.byteLength, frameEnd) &&
      (matches(bytes, meta, "Xing") || matches(bytes, meta, "Info")) &&
      (view.getUint32(meta + 4) & 1) !== 0
    ) {
      count = view.getUint32(meta + 8);
    } else if (vbri + 18 <= Math.min(view.byteLength, frameEnd) && matches(bytes, vbri, "VBRI")) {
      count = view.getUint32(vbri + 14);
    }
    const minRate = first.version === 3 ? 32 : 8;
    const maxRate = first.version === 3 ? 320 : 160;
    const scale = first.version === 3 ? 144_000 : 72_000;
    const byteCount = objectSize - start;
    const minSize = Math.floor((scale * minRate) / first.frequency);
    const maxSize = Math.floor((scale * maxRate) / first.frequency) + 1;
    if (count < 2 || count * minSize > byteCount || count * maxSize < byteCount - 128) return null;
    return (count * first.samples * 1000) / first.frequency;
  }

  const end = matches(bytes, bytes.length - 128, "TAG") ? bytes.length - 128 : bytes.length;
  let frames = 0;
  for (let offset = start; offset < end; frames++) {
    const frame = mp3Frame(view, offset);
    if (
      !frame ||
      frame.frequency !== first.frequency ||
      frame.version !== first.version ||
      frame.size < 4 ||
      offset + frame.size > end
    )
      return null;
    offset += frame.size;
  }
  return frames >= 2 ? (frames * first.samples * 1000) / first.frequency : null;
}

interface Mp4Box {
  start: number;
  end: number;
  typeAt: number;
}

function findBox(bytes: Uint8Array, view: DataView, from: number, to: number, name: string): Mp4Box | null {
  let boxes = 0;
  for (let offset = from; offset + 8 <= Math.min(bytes.length, to) && boxes < 4096; boxes++) {
    const size = view.getUint32(offset);
    const header = size === 1 ? 16 : 8;
    if (offset + header > Math.min(bytes.length, to)) return null;
    const length = size === 1 ? Number(view.getBigUint64(offset + 8)) : size || to - offset;
    if (!Number.isSafeInteger(length) || length < header || length > to - offset) return null;
    const item = {
      start: offset + header,
      end: offset + length,
      typeAt: offset + 4,
    };
    if (matches(bytes, item.typeAt, name)) return item;
    offset = item.end;
  }
  return null;
}

function mp4Duration(bytes: Uint8Array, view: DataView, objectSize: number): number | null {
  if (!matches(bytes, 4, "ftyp")) return null;
  const ftyp = findBox(bytes, view, 0, objectSize, "ftyp");
  const moov = ftyp && findBox(bytes, view, ftyp.end, objectSize, "moov");
  if (!moov || moov.end > bytes.length) return null;
  let audio = false;
  const trackEnd = Math.min(moov.end, bytes.length);
  let from = moov.start;
  for (let count = 0; from < trackEnd && count < 256; count++) {
    const trak = findBox(bytes, view, from, moov.end, "trak");
    if (!trak) break;
    const mdia = findBox(bytes, view, trak.start, trak.end, "mdia");
    const hdlr = mdia && findBox(bytes, view, mdia.start, mdia.end, "hdlr");
    if (hdlr && hdlr.start + 12 <= Math.min(hdlr.end, bytes.length)) {
      if (matches(bytes, hdlr.start + 8, "vide")) return null;
      if (matches(bytes, hdlr.start + 8, "soun")) audio = true;
    }
    from = trak.end;
  }
  if (!audio) return null;
  const header = findBox(bytes, view, moov.start, moov.end, "mvhd");
  if (!header) return null;
  const version = bytes[header.start];
  if (version !== 0 && version !== 1) return null;
  const timescaleAt = header.start + (version === 0 ? 12 : 20);
  if (timescaleAt + (version === 0 ? 8 : 12) > Math.min(header.end, bytes.length)) return null;
  const scale = view.getUint32(timescaleAt);
  const duration =
    version === 0 ? view.getUint32(timescaleAt + 4) : Number(view.getBigUint64(timescaleAt + 4));
  if (!scale || !Number.isSafeInteger(duration) || duration <= 0) return null;
  return (duration / scale) * 1000;
}

export function radioTrackDurationMs(
  mimeType: RadioAudioMimeType,
  bytes: Uint8Array,
  objectSize = bytes.length,
): number | null {
  if (
    !Number.isSafeInteger(objectSize) ||
    objectSize <= 0 ||
    objectSize > RADIO_UPLOAD_MAX_BYTES ||
    bytes.length > objectSize
  )
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const duration =
    mimeType === "audio/mpeg" ? mp3Duration(bytes, view, objectSize) : mp4Duration(bytes, view, objectSize);
  if (duration === null || duration < RADIO_TRACK_MIN_MS || duration > RADIO_TRACK_MAX_MS) return null;
  return Math.round(duration);
}
