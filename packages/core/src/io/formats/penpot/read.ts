import { unzipSync, strFromU8 } from 'fflate'

import { SceneGraph } from '#core/scene-graph'
import type { SceneNode, Variable, VariableCollection } from '#core/scene-graph'
import { populateInstanceChildren } from '#core/scene-graph/instances'

import {
  pathCommandsToVectorNetwork,
  penpotAlignItemsToCounter,
  penpotColorToColor,
  penpotConstraintHToConstraint,
  penpotConstraintVToConstraint,
  penpotFillsToFills,
  penpotJustifyToAlign,
  penpotLayoutToLayoutMode,
  penpotShadowsToEffects,
  penpotShapeTypeToNodeType,
  penpotStrokesToStrokes,
  penpotTextContentToText
} from './convert'
import type {
  PenpotComponent,
  PenpotFileEntry,
  PenpotFileMeta,
  PenpotLibraryColor,
  PenpotManifest,
  PenpotPage,
  PenpotShape,
  PenpotTextNode,
  PenpotUuid
} from './types'
import { PENPOT_ROOT_FRAME_ID } from './types'

interface ReadContext {
  graph: SceneGraph
  uuidToNodeId: Map<PenpotUuid, string>
  componentRoots: Map<PenpotUuid, PenpotUuid>
}

const PLUGIN_ID_PENPOT = 'org.penpot'

function decodeJsonEntry(zip: Record<string, Uint8Array>, path: string): unknown {
  const data = zip[path] as Uint8Array | undefined
  if (!data) return null
  try {
    return JSON.parse(strFromU8(data))
  } catch {
    return null
  }
}

function applyShapeBaseGeometry(target: SceneNode, shape: PenpotShape): void {
  if (typeof shape.x === 'number') target.x = shape.x
  else if (shape.selrect) target.x = shape.selrect.x

  if (typeof shape.y === 'number') target.y = shape.y
  else if (shape.selrect) target.y = shape.selrect.y

  if (typeof shape.width === 'number') target.width = shape.width
  else if (shape.selrect) target.width = shape.selrect.width

  if (typeof shape.height === 'number') target.height = shape.height
  else if (shape.selrect) target.height = shape.selrect.height

  if (typeof shape.rotation === 'number') target.rotation = shape.rotation
}

function applyShapeStyling(target: SceneNode, shape: PenpotShape): void {
  if (shape.fills) target.fills = penpotFillsToFills(shape.fills)
  if (shape.strokes) target.strokes = penpotStrokesToStrokes(shape.strokes)
  if (shape.shadow) target.effects = penpotShadowsToEffects(shape.shadow)
  if (shape.blur?.value) {
    target.effects = [
      ...target.effects,
      {
        type: 'LAYER_BLUR',
        color: { r: 0, g: 0, b: 0, a: 1 },
        offset: { x: 0, y: 0 },
        radius: shape.blur.value,
        spread: 0,
        visible: !shape.blur.hidden
      }
    ]
  }

  if (typeof shape.opacity === 'number') target.opacity = shape.opacity
  if (typeof shape.hidden === 'boolean') target.visible = !shape.hidden
  if (typeof shape.blocked === 'boolean') target.locked = shape.blocked
}

function applyShapeCorners(target: SceneNode, shape: PenpotShape): void {
  const r1 = shape.r1 ?? shape.rx
  const r2 = shape.r2 ?? shape.rx
  const r3 = shape.r3 ?? shape.rx
  const r4 = shape.r4 ?? shape.rx
  if (r1 !== undefined) target.topLeftRadius = r1
  if (r2 !== undefined) target.topRightRadius = r2
  if (r3 !== undefined) target.bottomRightRadius = r3
  if (r4 !== undefined) target.bottomLeftRadius = r4
  const radii = [r1, r2, r3, r4].filter((r): r is number => typeof r === 'number')
  if (radii.length > 0) {
    const allEqual = radii.every((r) => r === radii[0])
    target.cornerRadius = radii[0]
    target.independentCorners = !allEqual
  }
}

function applyShapeLayout(target: SceneNode, shape: PenpotShape): void {
  target.horizontalConstraint = penpotConstraintHToConstraint(shape['constraints-h'])
  target.verticalConstraint = penpotConstraintVToConstraint(shape['constraints-v'])

  target.layoutMode = penpotLayoutToLayoutMode(shape)
  if (target.layoutMode !== 'NONE') {
    target.primaryAxisAlign = penpotJustifyToAlign(shape['layout-justify-content'])
    target.counterAxisAlign = penpotAlignItemsToCounter(shape['layout-align-items'])
    const gap = shape['layout-gap']
    if (gap) {
      target.itemSpacing = gap['column-gap'] ?? gap['row-gap'] ?? 0
      target.counterAxisSpacing = gap['row-gap'] ?? 0
    }
    const pad = shape['layout-padding']
    if (pad) {
      target.paddingTop = pad.p1 ?? 0
      target.paddingRight = pad.p2 ?? pad.p1 ?? 0
      target.paddingBottom = pad.p3 ?? pad.p1 ?? 0
      target.paddingLeft = pad.p4 ?? pad.p2 ?? pad.p1 ?? 0
    }
  }
}

function applyShapeContent(target: SceneNode, shape: PenpotShape): void {
  if (shape.type === 'text' && shape.content) {
    const text = penpotTextContentToText(shape.content as PenpotTextNode)
    target.text = text.text
    if (text.fontFamily) target.fontFamily = text.fontFamily
    if (text.fontSize) target.fontSize = text.fontSize
    if (text.fontWeight) target.fontWeight = text.fontWeight
    if (text.italic) target.italic = text.italic
    if (text.textAlignHorizontal) target.textAlignHorizontal = text.textAlignHorizontal
  }

  if ((shape.type === 'path' || shape.type === 'bool') && Array.isArray(shape.content)) {
    target.vectorNetwork = pathCommandsToVectorNetwork(shape.content)
  }
}

function attachOpaqueRefs(target: SceneNode, shape: PenpotShape): void {
  if (shape['component-id']) {
    target.componentId = shape['component-id']
  }
  if (shape['shape-ref']) {
    target.pluginData.push({
      pluginId: PLUGIN_ID_PENPOT,
      key: 'shape-ref',
      value: shape['shape-ref']
    })
  }
  if (shape.touched && shape.touched.length > 0) {
    target.pluginData.push({
      pluginId: PLUGIN_ID_PENPOT,
      key: 'touched',
      value: JSON.stringify(shape.touched)
    })
  }
  if (shape['svg-attrs']) {
    target.pluginData.push({
      pluginId: PLUGIN_ID_PENPOT,
      key: 'svg-attrs',
      value: JSON.stringify(shape['svg-attrs'])
    })
  }
}

function resolveSceneNodeType(shape: PenpotShape): SceneNode['type'] {
  if (shape['main-instance'] || shape['component-root']) return 'COMPONENT'
  if (shape['component-id']) return 'INSTANCE'
  return penpotShapeTypeToNodeType(shape.type)
}

function shapeToSceneNode(
  ctx: ReadContext,
  shape: PenpotShape,
  parentId: string
): SceneNode {
  const finalType = resolveSceneNodeType(shape)
  const node = ctx.graph.createNode(finalType, parentId, { name: shape.name })

  applyShapeBaseGeometry(node, shape)
  applyShapeStyling(node, shape)
  applyShapeCorners(node, shape)
  applyShapeLayout(node, shape)
  applyShapeContent(node, shape)
  attachOpaqueRefs(node, shape)

  ctx.uuidToNodeId.set(shape.id, node.id)
  return node
}

function createShapeTree(
  ctx: ReadContext,
  objects: Record<PenpotUuid, PenpotShape>,
  shapeId: PenpotUuid,
  parentId: string
): void {
  const shape = objects[shapeId] as PenpotShape | undefined
  if (!shape) return
  const node = shapeToSceneNode(ctx, shape, parentId)
  if (shape.shapes) {
    for (const childId of shape.shapes) {
      createShapeTree(ctx, objects, childId, node.id)
    }
  }
}

function readPage(
  ctx: ReadContext,
  page: PenpotPage
): void {
  const sceneCanvas = ctx.graph.addPage(page.name || 'Page')
  const root = page.objects[PENPOT_ROOT_FRAME_ID] as PenpotShape | undefined
  const childIds =
    root?.shapes ?? Object.keys(page.objects).filter((id) => id !== PENPOT_ROOT_FRAME_ID)
  for (const childId of childIds) {
    createShapeTree(ctx, page.objects, childId, sceneCanvas.id)
  }
}

function readComponentLibrary(
  ctx: ReadContext,
  zip: Record<string, Uint8Array>,
  fileId: PenpotUuid,
  componentIds: PenpotUuid[]
): void {
  if (componentIds.length === 0) return
  const componentsPage = ctx.graph.addPage('Components')
  componentsPage.internalOnly = true

  for (const compId of componentIds) {
    const comp = decodeJsonEntry(
      zip,
      `files/${fileId}/components/${compId}.json`
    ) as PenpotComponent | null
    if (!comp) continue
    const compFrame = ctx.graph.createNode('COMPONENT', componentsPage.id, { name: comp.name })
    ctx.uuidToNodeId.set(comp.id, compFrame.id)

    const rootShape = comp.objects[comp['main-instance-id'] ?? PENPOT_ROOT_FRAME_ID] as
      | PenpotShape
      | undefined
    const childIds =
      rootShape?.shapes ?? Object.keys(comp.objects).filter((id) => id !== PENPOT_ROOT_FRAME_ID)
    for (const childId of childIds) {
      createShapeTree(ctx, comp.objects, childId, compFrame.id)
    }
  }
}

function readColorLibrary(graph: SceneGraph, zip: Record<string, Uint8Array>, fileId: PenpotUuid): void {
  const colorsPath = `files/${fileId}/colors.json`
  const colors = decodeJsonEntry(zip, colorsPath) as Record<PenpotUuid, PenpotLibraryColor> | null
  if (!colors) return
  const collectionId = `penpot-colors-${fileId}`
  const modeId = `${collectionId}:default`
  const collection: VariableCollection = {
    id: collectionId,
    name: 'Penpot Colors',
    modes: [{ modeId, name: 'Default' }],
    defaultModeId: modeId,
    variableIds: []
  }
  graph.addCollection(collection)
  for (const [id, c] of Object.entries(colors)) {
    if (!c.color) continue
    const variable: Variable = {
      id,
      name: c.path ? `${c.path}/${c.name}` : c.name,
      type: 'COLOR',
      collectionId,
      valuesByMode: { [modeId]: penpotColorToColor(c.color, c.opacity) },
      description: '',
      hiddenFromPublishing: false
    }
    graph.addVariable(variable)
    collection.variableIds.push(id)
  }
}

function readMediaLibrary(graph: SceneGraph, zip: Record<string, Uint8Array>, fileId: PenpotUuid): void {
  const prefix = `files/${fileId}/media/`
  for (const path of Object.keys(zip)) {
    if (!path.startsWith(prefix)) continue
    if (path.endsWith('.json')) continue
    const id = path.slice(prefix.length)
    if (!id) continue
    graph.images.set(id, zip[path])
  }
}

function populateInstances(graph: SceneGraph): void {
  for (const node of graph.getAllNodes()) {
    if (node.type === 'INSTANCE' && node.componentId && node.childIds.length === 0) {
      const component = graph.getNode(node.componentId)
      if (component) populateInstanceChildren(graph, node.id, node.componentId)
    }
  }
}

function rewriteComponentRefs(graph: SceneGraph, ctx: ReadContext): void {
  for (const node of graph.getAllNodes()) {
    if (node.componentId) {
      const mapped = ctx.uuidToNodeId.get(node.componentId)
      if (mapped) node.componentId = mapped
    }
  }
}

function collectComponentIdsFromZip(
  zip: Record<string, Uint8Array>,
  fileId: PenpotUuid
): PenpotUuid[] {
  const componentIds: PenpotUuid[] = []
  const prefix = `files/${fileId}/components/`
  for (const path of Object.keys(zip)) {
    if (path.startsWith(prefix) && path.endsWith('.json')) {
      componentIds.push(path.slice(prefix.length, -'.json'.length))
    }
  }
  return componentIds
}

function readAllPages(
  ctx: ReadContext,
  zip: Record<string, Uint8Array>,
  fileId: PenpotUuid,
  pageIds: PenpotUuid[]
): void {
  const visited = new Set<PenpotUuid>()
  for (const pageId of pageIds) {
    const page = decodeJsonEntry(
      zip,
      `files/${fileId}/pages/${pageId}.json`
    ) as PenpotPage | null
    if (page) {
      readPage(ctx, page)
      visited.add(pageId)
    }
  }
  const pagePrefix = `files/${fileId}/pages/`
  for (const path of Object.keys(zip)) {
    if (!path.startsWith(pagePrefix) || !path.endsWith('.json')) continue
    const id = path.slice(pagePrefix.length, -'.json'.length)
    if (visited.has(id)) continue
    const page = decodeJsonEntry(zip, path) as PenpotPage | null
    if (page) readPage(ctx, page)
  }
}

function tagRootNode(graph: SceneGraph, fileEntry: PenpotFileEntry): void {
  const root = graph.getNode(graph.rootId)
  if (!root) return
  root.name = fileEntry.name || 'Penpot Document'
  root.pluginData.push({
    pluginId: `${PLUGIN_ID_PENPOT}/file`,
    key: 'file-id',
    value: fileEntry.id
  })
}

function validateManifest(zip: Record<string, Uint8Array>): {
  manifest: PenpotManifest
  fileEntry: PenpotFileEntry
} {
  const manifest = decodeJsonEntry(zip, 'manifest.json') as PenpotManifest | null
  if (!manifest) throw new Error('Penpot file is missing manifest.json')
  if (manifest.version !== 3) {
    throw new Error(`Unsupported Penpot file version ${manifest.version}; only v3 is supported`)
  }
  const fileEntry = manifest.files[0] as PenpotFileEntry | undefined
  if (!fileEntry) throw new Error('Penpot manifest has no files')
  return { manifest, fileEntry }
}

export function parsePenpotFile(buffer: Uint8Array): SceneGraph {
  const zip = unzipSync(buffer)
  const { fileEntry } = validateManifest(zip)

  const graph = new SceneGraph()
  for (const page of graph.getPages(true)) graph.deleteNode(page.id)

  const ctx: ReadContext = {
    graph,
    uuidToNodeId: new Map(),
    componentRoots: new Map()
  }

  const fileMeta = decodeJsonEntry(zip, `files/${fileEntry.id}.json`) as PenpotFileMeta | null
  const pageIds = fileMeta?.options?.['pages-index'] ?? []

  readMediaLibrary(graph, zip, fileEntry.id)
  readColorLibrary(graph, zip, fileEntry.id)
  readComponentLibrary(ctx, zip, fileEntry.id, collectComponentIdsFromZip(zip, fileEntry.id))
  readAllPages(ctx, zip, fileEntry.id, pageIds)

  rewriteComponentRefs(graph, ctx)
  populateInstances(graph)

  if (graph.getPages(true).length === 0) graph.addPage('Page 1')
  tagRootNode(graph, fileEntry)
  return graph
}

export async function readPenpotFile(file: File): Promise<SceneGraph> {
  const buffer = new Uint8Array(await file.arrayBuffer())
  return parsePenpotFile(buffer)
}
