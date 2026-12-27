import { inflateRawSync } from "node:zlib";

const MAX_ENTRIES = 10_000;
const INVALID = "The archive directory is invalid.";

export interface ZipEntry {
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = viewOf(bytes);
  const minimumEndRecord = 22;
  const maximumCommentBytes = 65_535;
  const start = Math.max(0, bytes.length - minimumEndRecord - maximumCommentBytes);
  let endRecord = -1;
  for (let offset = bytes.length - minimumEndRecord; offset >= start; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0) throw new Error("The file is not a supported archive.");
  if (view.getUint16(endRecord + 4, true) !== 0 || view.getUint16(endRecord + 6, true) !== 0)
    throw new Error("The archive uses multiple disks.");
  const count = view.getUint16(endRecord + 10, true);
  const directorySize = view.getUint32(endRecord + 12, true);
  const directoryOffset = view.getUint32(endRecord + 16, true);
  const directoryEnd = directoryOffset + directorySize;
  if (view.getUint16(endRecord + 8, true) !== count || count > MAX_ENTRIES || directoryEnd > endRecord)
    throw new Error(INVALID);

  let offset = directoryOffset;
  const decoder = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > directoryEnd || view.getUint32(offset, true) !== 0x02014b50) throw new Error(INVALID);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > directoryEnd) throw new Error(INVALID);
    entries.push({
      name: decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)),
      flags: view.getUint16(offset + 8, true),
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      uncompressedSize: view.getUint32(offset + 24, true),
      localOffset: view.getUint32(offset + 42, true),
    });
    offset = entryEnd;
  }
  return entries;
}

export function readZipEntry(bytes: Uint8Array, entry: ZipEntry, maxBytes: number): Uint8Array {
  const view = viewOf(bytes);
  const { flags, method, compressedSize, uncompressedSize, localOffset } = entry;
  if (
    (flags & 1) !== 0 ||
    uncompressedSize > maxBytes ||
    compressedSize > bytes.length ||
    (method !== 0 && method !== 8) ||
    localOffset + 30 > bytes.length ||
    view.getUint32(localOffset, true) !== 0x04034b50
  )
    throw new Error("The archive entry is not supported.");
  const bodyOffset =
    localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
  const bodyEnd = bodyOffset + compressedSize;
  if (bodyOffset > bytes.length || bodyEnd > bytes.length) throw new Error("The archive entry is invalid.");
  const compressed = bytes.subarray(bodyOffset, bodyEnd);
  const content = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: maxBytes });
  if (content.length !== uncompressedSize) throw new Error("The archive entry is incomplete.");
  return content;
}
