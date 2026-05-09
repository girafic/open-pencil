import { describe, expect, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'

import { parsePenpotFile, writePenpotFile } from '@open-pencil/core'
import { SceneGraph } from '@open-pencil/core/scene-graph'

function buildSampleGraph(): SceneGraph {
  const graph = new SceneGraph()
  for (const page of graph.getPages(true)) graph.deleteNode(page.id)
  const page = graph.addPage('Home')

  const frame = graph.createNode('FRAME', page.id, {
    name: 'Hero',
    x: 10,
    y: 20,
    width: 400,
    height: 300,
    fills: [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9, a: 1 }, opacity: 1, visible: true }]
  })

  graph.createNode('RECTANGLE', frame.id, {
    name: 'Card',
    x: 20,
    y: 30,
    width: 120,
    height: 80,
    cornerRadius: 8,
    fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.4, b: 0.9, a: 1 }, opacity: 1, visible: true }],
    strokes: [
      {
        color: { r: 0, g: 0, b: 0, a: 1 },
        weight: 2,
        opacity: 1,
        visible: true,
        align: 'INSIDE',
        dashPattern: []
      }
    ]
  })

  graph.createNode('TEXT', frame.id, {
    name: 'Headline',
    x: 20,
    y: 130,
    width: 300,
    height: 40,
    text: 'Hello Penpot',
    fontSize: 24,
    fontFamily: 'Inter',
    fontWeight: 600,
    fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }]
  })

  graph.createNode('ELLIPSE', frame.id, {
    name: 'Dot',
    x: 200,
    y: 30,
    width: 32,
    height: 32,
    fills: [{ type: 'SOLID', color: { r: 1, g: 0.4, b: 0.4, a: 1 }, opacity: 1, visible: true }]
  })

  return graph
}

describe('penpot writer', () => {
  test('produces a valid v3 manifest with one file', async () => {
    const graph = buildSampleGraph()
    const data = await writePenpotFile(graph)
    const zip = unzipSync(data)
    const manifest = JSON.parse(strFromU8(zip['manifest.json']))
    expect(manifest.version).toBe(3)
    expect(manifest.type).toBe('penpot/export-files')
    expect(manifest.files).toHaveLength(1)
    expect(manifest.files[0].id).toMatch(/^[0-9a-f-]{36}$/)
    const fileMetaPath = `files/${manifest.files[0].id}.json`
    expect(zip[fileMetaPath]).toBeDefined()
  })

  test('emits one page json per visible page', async () => {
    const graph = buildSampleGraph()
    graph.addPage('Page 2')
    const data = await writePenpotFile(graph)
    const zip = unzipSync(data)
    const manifest = JSON.parse(strFromU8(zip['manifest.json']))
    const fileId = manifest.files[0].id
    const pagePaths = Object.keys(zip).filter(
      (p) => p.startsWith(`files/${fileId}/pages/`) && p.endsWith('.json')
    )
    expect(pagePaths.length).toBe(2)
  })

  test('round-trips frame, rectangle, text, ellipse', async () => {
    const graph = buildSampleGraph()
    const data = await writePenpotFile(graph)
    const reloaded = parsePenpotFile(data)

    const pages = reloaded.getPages()
    expect(pages).toHaveLength(1)
    expect(pages[0].name).toBe('Home')

    const allNodes = [...reloaded.getAllNodes()]
    const frame = allNodes.find((n) => n.name === 'Hero')
    const card = allNodes.find((n) => n.name === 'Card')
    const head = allNodes.find((n) => n.name === 'Headline')
    const dot = allNodes.find((n) => n.name === 'Dot')

    expect(frame).toBeDefined()
    expect(frame?.type).toBe('FRAME')
    expect(card?.type).toBe('RECTANGLE')
    expect(card?.cornerRadius).toBe(8)
    expect(card?.strokes.length).toBe(1)
    expect(head?.type).toBe('TEXT')
    expect(head?.text).toBe('Hello Penpot')
    expect(head?.fontSize).toBe(24)
    expect(dot?.type).toBe('ELLIPSE')
  })
})

describe('penpot reader', () => {
  test('rejects non-v3 files', async () => {
    const fakeManifest = JSON.stringify({
      version: 2,
      type: 'penpot/export-files',
      files: [],
      relations: []
    })
    const { zipSync, strToU8 } = await import('fflate')
    const data = zipSync({ 'manifest.json': strToU8(fakeManifest) })
    expect(() => parsePenpotFile(data)).toThrow(/version 2/)
  })
})
