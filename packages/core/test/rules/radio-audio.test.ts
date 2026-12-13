import { expect, test } from "bun:test";
import { RADIO_UPLOAD_MAX_BYTES, radioTrackDurationMs } from "#src/rules/radio-audio.ts";

function u32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

const ascii = (value: string) => new TextEncoder().encode(value);
const box = (type: string, ...parts: Uint8Array[]) =>
  concat(u32(8 + parts.reduce((sum, part) => sum + part.length, 0)), ascii(type), ...parts);

function mp3(frames: number, indexed = false) {
  const bytes = new Uint8Array(384 * frames);
  const header = Uint8Array.of(0xff, 0xfb, 0x94, 0);
  for (let i = 0; i < frames; i++) bytes.set(header, i * 384);
  if (indexed) bytes.set(concat(ascii("Info"), u32(1), u32(frames)), 36);
  return bytes;
}

function mp4(ticks: number, handler = "soun", atEnd = false) {
  const ftyp = box("ftyp", ascii("M4A "), u32(0));
  const mvhd = box("mvhd", new Uint8Array(12), u32(1000), u32(ticks));
  const hdlr = box("hdlr", new Uint8Array(8), ascii(handler));
  const moov = box("moov", mvhd, box("trak", box("mdia", hdlr)));
  const mdat = box("mdat", new Uint8Array(384));
  return atEnd ? concat(ftyp, mdat, moov) : concat(ftyp, moov, mdat);
}

test("derives indexed MP3 duration from two MPEG frames and the header count", () => {
  const file = mp3(500, true);
  expect(radioTrackDurationMs("audio/mpeg", file.subarray(0, 800), file.length)).toBe(12_000);
  new DataView(file.buffer).setUint32(44, 20_000);
  expect(radioTrackDurationMs("audio/mpeg", file.subarray(0, 800), file.length)).toBeNull();
});

test("counts MP3 frames when the file has no index, including after an ID3 tag", () => {
  const id3 = Uint8Array.of(0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 5);
  const file = concat(id3, new Uint8Array(5), mp3(500));
  expect(radioTrackDurationMs("audio/mpeg", file)).toBe(12_000);
  expect(radioTrackDurationMs("audio/mpeg", file.subarray(0, 800), file.length)).toBeNull();
});

test("reads MP4 movie duration with either atom order and rejects video", () => {
  expect(radioTrackDurationMs("audio/mp4", mp4(14_001))).toBe(14_001);
  expect(radioTrackDurationMs("audio/mp4", mp4(14_001, "soun", true))).toBe(14_001);
  const front = mp4(14_001);
  expect(radioTrackDurationMs("audio/mp4", front.subarray(0, 100), front.length)).toBe(14_001);
  expect(radioTrackDurationMs("audio/mp4", mp4(14_001, "vide"))).toBeNull();
});

test("rejects malformed, mislabeled, oversized or out-of-window audio", () => {
  const file = mp3(500);
  expect(radioTrackDurationMs("audio/mp4", file)).toBeNull();
  expect(radioTrackDurationMs("audio/mpeg", file.subarray(0, 765))).toBeNull();
  expect(radioTrackDurationMs("audio/mpeg", file, RADIO_UPLOAD_MAX_BYTES + 1)).toBeNull();
  expect(radioTrackDurationMs("audio/mp4", mp4(9_999))).toBeNull();
  expect(radioTrackDurationMs("audio/mp4", mp4(900_001))).toBeNull();
  expect(radioTrackDurationMs("audio/mp4", mp4(900_000))).toBe(900_000);
});
