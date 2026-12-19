// Minimal zip writer for tests: one entry, deflated. `cut` keeps only that fraction of the compressed bytes
// (the central directory still describes the shorter data, like a zip whose copy stopped partway and was patched up).
import { deflateRawSync, crc32 } from "node:zlib";

export function zip(name, text, { cut = 1 } = {}) {
  const data = Buffer.from(text), full = deflateRawSync(data), n = Buffer.from(name), crc = crc32(data);
  const packed = full.subarray(0, Math.floor(full.length * cut));
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(n.length, 28);
  const cdOffset = 30 + n.length + packed.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  return new Blob([local, n, packed, central, n, end]);
}
