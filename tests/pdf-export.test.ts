import assert from 'node:assert/strict'
import test from 'node:test'
import { jpegBlobToPdf } from '../src/client/pdf-export'

test('single-page PDF embeds the JPEG and valid xref offsets', async () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
  const pdf = await jpegBlobToPdf(new Blob([jpeg], { type: 'image/jpeg' }), 40, 30)
  assert.equal(pdf.type, 'application/pdf')
  const text = new TextDecoder('latin1').decode(new Uint8Array(await pdf.arrayBuffer()))
  assert.ok(text.startsWith('%PDF-1.4\n'))
  assert.ok(text.includes('/MediaBox [0 0 40 30]'))
  assert.ok(text.includes('/Width 40 /Height 30'))
  assert.ok(text.includes('/Filter /DCTDecode /Length 4'))
  assert.ok(text.includes(`startxref\n`))
  assert.ok(text.endsWith('%%EOF\n'))

  const startXref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1])
  assert.ok(Number.isInteger(startXref))
  assert.ok(text.slice(startXref, startXref + 5) === 'xref\n')
  const xrefLines = text.slice(startXref).split('\n')
  assert.equal(xrefLines[0], 'xref')
  assert.equal(xrefLines[1], '0 6')
  assert.equal(xrefLines[2], '0000000000 65535 f\r')
  for (let index = 1; index <= 5; index += 1) {
    const offset = Number.parseInt(xrefLines[2 + index].slice(0, 10), 10)
    assert.equal(text.slice(offset, offset + `${index} 0 obj`.length), `${index} 0 obj`)
  }
})
