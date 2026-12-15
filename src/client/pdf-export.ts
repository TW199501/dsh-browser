/**
 * Build a single-page PDF containing one JPEG. The PDF objects are emitted
 * directly so the plugin does not need a PDF runtime dependency for a
 * screenshot-sized image.
 */
export async function jpegBlobToPdf(jpeg: Blob, width: number, height: number): Promise<Blob> {
  const jpegBytes = new Uint8Array(await jpeg.arrayBuffer())
  const pageWidth = Math.max(1, Math.round(width))
  const pageHeight = Math.max(1, Math.round(height))
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  let offset = 0
  const add = (chunk: string | Uint8Array): void => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk
    parts.push(bytes)
    offset += bytes.length
  }
  const objectOffsets: number[] = [0, 0, 0, 0, 0, 0]

  add('%PDF-1.4\n')
  objectOffsets[1] = offset
  add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  objectOffsets[2] = offset
  add('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')
  objectOffsets[3] = offset
  add(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
  )
  objectOffsets[4] = offset
  add(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pageWidth} /Height ${pageHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  )
  add(jpegBytes)
  add('\nendstream\nendobj\n')
  const content = encoder.encode(`q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`)
  objectOffsets[5] = offset
  add(`5 0 obj\n<< /Length ${content.length} >>\nstream\n`)
  add(content)
  add('\nendstream\nendobj\n')
  const xrefOffset = offset
  add('xref\n0 6\n0000000000 65535 f\r\n')
  for (let index = 1; index <= 5; index += 1) {
    add(`${String(objectOffsets[index]).padStart(10, '0')} 00000 n\r\n`)
  }
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`)
  return new Blob(parts as unknown as BlobPart[], { type: 'application/pdf' })
}
