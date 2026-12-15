import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BROWSER_BACKUP_FORMAT,
  BROWSER_BACKUP_VERSION,
  buildBrowserBackup,
  mergeBrowserBackup,
  parseBrowserBackup,
  serializeBrowserBackup,
} from '../src/client/backup'
import type { BrowserPageAnnotation } from '../src/shared/browser-grab-types'

function annotation(id: string, comment: string): BrowserPageAnnotation {
  return {
    id,
    browserPageId: 'page-1',
    comment,
    intent: 'change',
    priority: 'important',
    createdAt: '2026-12-15T00:00:00.000Z',
    payload: {
      page: {
        sanitizedUrl: 'https://example.com/',
        title: 'Example',
        viewportWidth: 800,
        viewportHeight: 600,
        scrollX: 0,
        scrollY: 0,
        devicePixelRatio: 1,
        capturedAt: '2026-12-15T00:00:00.000Z',
      },
      target: {
        tagName: 'P',
        selector: 'p',
        textSnippet: 'Example text',
        htmlSnippet: '<p>Example text</p>',
        attributes: {},
        accessibility: {
          role: null,
          accessibleName: null,
          ariaLabel: null,
          ariaLabelledBy: null,
        },
        rectViewport: { x: 0, y: 0, width: 100, height: 20 },
        rectPage: { x: 0, y: 0, width: 100, height: 20 },
        computedStyles: {
          display: 'block',
          position: 'static',
          width: '100px',
          height: '20px',
          margin: '0px',
          padding: '0px',
          color: 'rgb(0, 0, 0)',
          backgroundColor: 'rgb(255, 255, 255)',
          border: '0px',
          borderRadius: '0px',
          fontFamily: 'sans-serif',
          fontSize: '16px',
          fontWeight: '400',
          lineHeight: '20px',
          textAlign: 'left',
          zIndex: 'auto',
        },
      },
      nearbyText: [],
      ancestorPath: ['body'],
      screenshot: null,
    },
  }
}

function historyEntry(url: string, lastVisitedAt: number, visitCount: number) {
  return {
    url,
    normalizedUrl: url,
    title: `Title ${url}`,
    faviconUrl: null,
    lastVisitedAt,
    visitCount,
  }
}

test('backup round-trip keeps annotations and history', () => {
  const annotations = { 'https://example.com/': [annotation('a1', 'Keep me')] }
  const history = [historyEntry('https://example.com/', 100, 2)]
  const serialized = serializeBrowserBackup({ annotations, history })
  const parsed = parseBrowserBackup(serialized)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.backup.format, BROWSER_BACKUP_FORMAT)
  assert.equal(parsed.backup.version, BROWSER_BACKUP_VERSION)
  assert.equal(parsed.backup.annotations['https://example.com/']?.[0]?.comment, 'Keep me')
  assert.equal(parsed.backup.history[0]?.url, 'https://example.com/')
})

test('parse rejects invalid and unsupported backups', () => {
  assert.deepEqual(parseBrowserBackup('not json'), { ok: false, error: 'invalid' })
  assert.deepEqual(parseBrowserBackup('{}'), { ok: false, error: 'invalid' })
  assert.deepEqual(
    parseBrowserBackup(JSON.stringify({ format: BROWSER_BACKUP_FORMAT, version: 99 })),
    { ok: false, error: 'unsupported' },
  )
  assert.deepEqual(
    parseBrowserBackup(
      JSON.stringify({ format: BROWSER_BACKUP_FORMAT, version: 1, annotations: [], history: [] }),
    ),
    { ok: false, error: 'invalid' },
  )
})

test('merge keeps local entries, updates matching ids and dedupes history', () => {
  const localAnnotations = {
    'https://example.com/': [annotation('local', 'Local'), annotation('shared', 'Old local')],
  }
  const localHistory = [
    historyEntry('https://example.com/', 100, 2),
    historyEntry('https://local.example/', 50, 1),
  ]
  const backup = buildBrowserBackup({
    annotations: {
      'https://example.com/': [annotation('shared', 'From backup'), annotation('new', 'New')],
    },
    history: [
      historyEntry('https://example.com/', 200, 5),
      historyEntry('https://backup.example/', 150, 1),
    ],
  })
  const merged = mergeBrowserBackup({ annotations: localAnnotations, history: localHistory }, backup)
  const list = merged.annotations['https://example.com/'] ?? []
  assert.deepEqual(list.map((item) => item.id).sort(), ['local', 'new', 'shared'])
  assert.equal(list.find((item) => item.id === 'shared')?.comment, 'From backup')
  assert.equal(merged.importedAnnotations, 2)
  assert.equal(merged.history.length, 3)
  const example = merged.history.find((item) => item.url === 'https://example.com/')
  assert.equal(example?.lastVisitedAt, 200)
  assert.equal(example?.visitCount, 5)
  assert.equal(merged.history[0]?.url, 'https://example.com/')
})

test('backup parsing drops unsafe annotation URLs and invalid history', () => {
  const backup = buildBrowserBackup({ annotations: {}, history: [] })
  const raw = JSON.parse(JSON.stringify(backup)) as Record<string, unknown>
  raw.annotations = {
    'javascript:alert(1)': [annotation('bad', 'Drop me')],
    'https://ok.example/path?secret=1': [annotation('ok', 'Keep')],
  }
  raw.history = [
    { ...historyEntry('javascript:alert(1)', 1, 1), url: 'javascript:alert(1)' },
    historyEntry('https://ok.example/', 1, 1),
  ]
  const parsed = parseBrowserBackup(JSON.stringify(raw))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.deepEqual(Object.keys(parsed.backup.annotations), ['https://ok.example/path'])
  assert.deepEqual(parsed.backup.history.map((item) => item.url), ['https://ok.example/'])
})
