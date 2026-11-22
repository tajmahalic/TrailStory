/**
 * Minimal TIFF IFD0 reader used to pull the full-size embedded JPEG preview
 * out of Canon CR2 files (CR2 is TIFF-based; IFD0's strip is a JPEG).
 * exifr's thumbnail() only returns the tiny IFD1 thumbnail, so we prefer this.
 */
export async function extractTiffIfd0Jpeg(file: Blob): Promise<Blob | undefined> {
  const head = new DataView(await file.slice(0, 64 * 1024).arrayBuffer());
  if (head.byteLength < 16) return undefined;
  const order = head.getUint16(0);
  const le = order === 0x4949; // "II"
  if (!le && order !== 0x4d4d) return undefined;
  if (head.getUint16(2, le) !== 42) return undefined;
  const ifd0 = head.getUint32(4, le);
  if (ifd0 < 8 || ifd0 + 2 > head.byteLength) return undefined;

  const count = head.getUint16(ifd0, le);
  if (ifd0 + 2 + count * 12 + 4 > head.byteLength) return undefined;
  let offset: number | undefined;
  let length: number | undefined;
  for (let i = 0; i < count; i++) {
    const e = ifd0 + 2 + i * 12;
    if (e + 12 > head.byteLength) break;
    const tag = head.getUint16(e, le);
    if (tag !== 0x0111 && tag !== 0x0117) continue;
    const type = head.getUint16(e + 2, le);
    if ((type !== 3 && type !== 4) || head.getUint32(e + 4, le) !== 1) return undefined;
    const val = type === 3 ? head.getUint16(e + 8, le) : head.getUint32(e + 8, le);
    if (tag === 0x0111) offset = val; // StripOffsets
    if (tag === 0x0117) length = val; // StripByteCounts
  }
  if (!offset || !length || offset + length > file.size) return undefined;

  const jpeg = file.slice(offset, offset + length, "image/jpeg");
  const soi = new Uint8Array(await jpeg.slice(0, 2).arrayBuffer());
  return soi[0] === 0xff && soi[1] === 0xd8 ? jpeg : undefined;
}
