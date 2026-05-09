import { strToU8, zipSync, type Zippable } from 'fflate'

import type { SceneGraph, SceneNode } from '#core/scene-graph'

import {
  alignToPenpotJustify,
  colorToPenpotHex,
  constraintToPenpotH,
  constraintToPenpotV,
  counterToPenpotAlignItems,
  effectsToPenpotBlur,
  effectsToPenpotShadows,
  fillsToPenpotFills,
  layoutModeToPenpot,
  nodeTypeToPenpotShapeType,
  strokesToPenpotStrokes,
  textNodeToPenpotContent,
  vectorNetworkToPathCommands
} from './convert'
import type {
  PenpotComponent,
  PenpotFileEntry,
  PenpotFileMeta,
  PenpotLibraryColor,
  PenpotManifest,
  PenpotPage,
  PenpotShape,
  PenpotUuid
} from './types'
import { PENPOT_ROOT_FRAME_ID } from './types'

const PLUGIN_ID_PENPOT = 'org.penpot'

function uuid(): PenpotUuid {
  if (typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function getPluginValue(node: SceneNode, key: string): string | undefined {
  return node.pluginData.find(
    (p) => p.pluginId === PLUGIN_ID_PENPOT && p.key === key
  )?.value
}

function buildSelrect(node: SceneNode): PenpotShape['selrect'] {
  return {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    x1: node.x,
    y1: node.y,
    x2: node.x + node.width,
    y2: node.y + node.height
  }
}

function applyVisualProperties(shape: PenpotShape, node: SceneNode): void {
  if (node.fills.length > 0) shape.fills = fillsToPenpotFills(node.fills)
  if (node.strokes.length > 0) shape.strokes = strokesToPenpotStrokes(node.strokes)
  if (node.effects.length > 0) {
    const shadows = effectsToPenpotShadows(node.effects)
    if (shadows.length > 0) shape.shadow = shadows
    const blur = effectsToPenpotBlur(node.effects)
    if (blur) shape.blur = blur
  }

  if (node.opacity !== 1) shape.opacity = node.opacity
  if (!node.visible) shape.hidden = true
  if (node.locked) shape.blocked = true
}

function applyCorners(shape: PenpotShape, node: SceneNode): void {
  if (shape.type !== 'rect') return
  if (node.independentCorners) {
    shape.r1 = node.topLeftRadius
    shape.r2 = node.topRightRadius
    shape.r3 = node.bottomRightRadius
    shape.r4 = node.bottomLeftRadius
    return
  }
  if (node.cornerRadius) {
    shape.rx = node.cornerRadius
    shape.ry = node.cornerRadius
  }
}

function applyLayoutProperties(shape: PenpotShape, node: SceneNode): void {
  shape['constraints-h'] = constraintToPenpotH(node.horizontalConstraint)
  shape['constraints-v'] = constraintToPenpotV(node.verticalConstraint)
  if (node.layoutMode === 'NONE') return

  Object.assign(shape, layoutModeToPenpot(node))
  shape['layout-justify-content'] = alignToPenpotJustify(node.primaryAxisAlign)
  shape['layout-align-items'] = counterToPenpotAlignItems(node.counterAxisAlign)
  if (node.itemSpacing || node.counterAxisSpacing) {
    shape['layout-gap'] = {
      'column-gap': node.itemSpacing,
      'row-gap': node.counterAxisSpacing || node.itemSpacing
    }
  }
  if (node.paddingTop || node.paddingRight || node.paddingBottom || node.paddingLeft) {
    shape['layout-padding'] = {
      p1: node.paddingTop,
      p2: node.paddingRight,
      p3: node.paddingBottom,
      p4: node.paddingLeft
    }
  }
}

function applyContent(shape: PenpotShape, node: SceneNode): void {
  if (node.type === 'TEXT') {
    shape.content = textNodeToPenpotContent(node, fillsToPenpotFills(node.fills))
    return
  }
  if (node.type === 'VECTOR' && node.vectorNetwork) {
    shape.content = vectorNetworkToPathCommands(node.vectorNetwork)
  }
}

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function applyOpaqueRefs(shape: PenpotShape, node: SceneNode): void {
  const shapeRef = getPluginValue(node, 'shape-ref')
  if (shapeRef) shape['shape-ref'] = shapeRef

  const touchedRaw = getPluginValue(node, 'touched')
  if (touchedRaw) {
    const touched = safeJsonParse(touchedRaw) as string[] | null
    if (touched) shape.touched = touched
  }

  const svgAttrsRaw = getPluginValue(node, 'svg-attrs')
  if (svgAttrsRaw) {
    const svgAttrs = safeJsonParse(svgAttrsRaw) as Record<string, string> | null
    if (svgAttrs) shape['svg-attrs'] = svgAttrs
  }
}

function buildShapeBase(
  node: SceneNode,
  id: PenpotUuid,
  parentId: PenpotUuid,
  frameId: PenpotUuid,
  childIds: PenpotUuid[]
): PenpotShape {
  const shape: PenpotShape = {
    id,
    type: nodeTypeToPenpotShapeType(node),
    name: node.name,
    'parent-id': parentId,
    'frame-id': frameId,
    selrect: buildSelrect(node),
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    rotation: node.rotation,
    points: [
      { x: node.x, y: node.y },
      { x: node.x + node.width, y: node.y },
      { x: node.x + node.width, y: node.y + node.height },
      { x: node.x, y: node.y + node.height }
    ],
    transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    'transform-inverse': { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    shapes: childIds
  }
  applyVisualProperties(shape, node)
  applyCorners(shape, node)
  applyLayoutProperties(shape, node)
  applyContent(shape, node)
  applyOpaqueRefs(shape, node)
  return shape
}

interface WriteContext {
  graph: SceneGraph
  nodeIdToUuid: Map<string, PenpotUuid>
  componentUuidByNodeId: Map<string, PenpotUuid>
}

function getOrCreateUuid(ctx: WriteContext, nodeId: string): PenpotUuid {
  let id = ctx.nodeIdToUuid.get(nodeId)
  if (!id) {
    id = uuid()
    ctx.nodeIdToUuid.set(nodeId, id)
  }
  return id
}

function writeShapeRecursive(
  ctx: WriteContext,
  objects: Record<PenpotUuid, PenpotShape>,
  nodeId: string,
  parentUuid: PenpotUuid,
  frameUuid: PenpotUuid
): PenpotUuid | null {
  const node = ctx.graph.getNode(nodeId)
  if (!node || node.type === 'CANVAS') return null

  const id = getOrCreateUuid(ctx, nodeId)
  const childUuids: PenpotUuid[] = []
  const isFrameLike = nodeTypeToPenpotShapeType(node) === 'frame'
  const childFrameUuid = isFrameLike ? id : frameUuid

  for (const childId of node.childIds) {
    const childUuid = writeShapeRecursive(ctx, objects, childId, id, childFrameUuid)
    if (childUuid) childUuids.push(childUuid)
  }

  const shape = buildShapeBase(node, id, parentUuid, frameUuid, childUuids)

  if (node.type === 'INSTANCE' && node.componentId) {
    const compUuid = ctx.componentUuidByNodeId.get(node.componentId)
    if (compUuid) shape['component-id'] = compUuid
  }
  if (node.type === 'COMPONENT') {
    shape['component-root'] = true
    shape['main-instance'] = true
  }

  objects[id] = shape
  return id
}

function buildPage(ctx: WriteContext, page: SceneNode): PenpotPage {
  const pageUuid = getOrCreateUuid(ctx, page.id)
  const objects: Record<PenpotUuid, PenpotShape> = {}

  const rootChildIds: PenpotUuid[] = []
  for (const childId of page.childIds) {
    const childUuid = writeShapeRecursive(ctx, objects, childId, PENPOT_ROOT_FRAME_ID, PENPOT_ROOT_FRAME_ID)
    if (childUuid) rootChildIds.push(childUuid)
  }

  objects[PENPOT_ROOT_FRAME_ID] = {
    id: PENPOT_ROOT_FRAME_ID,
    type: 'frame',
    name: 'Root Frame',
    selrect: { x: 0, y: 0, width: 0, height: 0, x1: 0, y1: 0, x2: 0, y2: 0 },
    points: [],
    transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    'transform-inverse': { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    shapes: rootChildIds,
    'parent-id': PENPOT_ROOT_FRAME_ID,
    'frame-id': PENPOT_ROOT_FRAME_ID
  }

  return {
    id: pageUuid,
    name: page.name,
    objects
  }
}

function buildComponentJson(ctx: WriteContext, componentNode: SceneNode): PenpotComponent {
  const compUuid = ctx.componentUuidByNodeId.get(componentNode.id) ?? getOrCreateUuid(ctx, componentNode.id)
  const objects: Record<PenpotUuid, PenpotShape> = {}

  const rootShape = buildShapeBase(
    componentNode,
    PENPOT_ROOT_FRAME_ID,
    PENPOT_ROOT_FRAME_ID,
    PENPOT_ROOT_FRAME_ID,
    componentNode.childIds.map((cid) => getOrCreateUuid(ctx, cid))
  )
  rootShape.type = 'frame'
  objects[PENPOT_ROOT_FRAME_ID] = rootShape

  for (const childId of componentNode.childIds) {
    writeShapeRecursive(ctx, objects, childId, PENPOT_ROOT_FRAME_ID, PENPOT_ROOT_FRAME_ID)
  }

  return {
    id: compUuid,
    name: componentNode.name,
    'main-instance-id': PENPOT_ROOT_FRAME_ID,
    objects
  }
}

function buildColorLibrary(graph: SceneGraph): Record<PenpotUuid, PenpotLibraryColor> | null {
  const result: Record<PenpotUuid, PenpotLibraryColor> = {}
  let count = 0
  for (const variable of graph.variables.values()) {
    if (variable.type !== 'COLOR') continue
    const value = Object.values(variable.valuesByMode)[0]
    if (!value || typeof value !== 'object' || !('r' in value)) continue
    const id = uuid()
    result[id] = {
      id,
      name: variable.name,
      color: colorToPenpotHex(value),
      opacity: value.a
    }
    count++
  }
  return count > 0 ? result : null
}

function buildMediaIndex(
  graph: SceneGraph
): { entries: Array<{ path: string; data: Uint8Array }>; metaPath: string; meta: Record<PenpotUuid, unknown> } {
  const entries: Array<{ path: string; data: Uint8Array }> = []
  const meta: Record<PenpotUuid, unknown> = {}
  for (const [id, data] of graph.images) {
    entries.push({ path: id, data })
    meta[id] = { id, name: id, width: 0, height: 0, mtype: 'image/png' }
  }
  return { entries, metaPath: 'media.json', meta }
}

export async function writePenpotFile(graph: SceneGraph): Promise<Uint8Array> {
  const ctx: WriteContext = {
    graph,
    nodeIdToUuid: new Map(),
    componentUuidByNodeId: new Map()
  }

  const fileId = uuid()
  const fileName = graph.getNode(graph.rootId)?.name || 'OpenPencil Document'

  for (const node of graph.getAllNodes()) {
    if (node.type === 'COMPONENT') {
      ctx.componentUuidByNodeId.set(node.id, uuid())
    }
  }

  const visiblePages = graph.getPages(false)
  const pages: PenpotPage[] = visiblePages.map((p) => buildPage(ctx, p))
  const pageIds = pages.map((p) => p.id)

  const components: PenpotComponent[] = []
  for (const node of graph.getAllNodes()) {
    if (node.type === 'COMPONENT') {
      components.push(buildComponentJson(ctx, node))
    }
  }

  const fileEntry: PenpotFileEntry = {
    id: fileId,
    name: fileName,
    features: ['components/v2', 'fdata/objects-map']
  }

  const manifest: PenpotManifest = {
    version: 3,
    type: 'penpot/export-files',
    'generated-by': 'open-pencil',
    files: [fileEntry],
    relations: []
  }

  const fileMeta: PenpotFileMeta = {
    id: fileId,
    name: fileName,
    features: fileEntry.features,
    options: { 'pages-index': pageIds }
  }

  const zipEntries: Zippable = {
    'manifest.json': strToU8(JSON.stringify(manifest)),
    [`files/${fileId}.json`]: strToU8(JSON.stringify(fileMeta))
  }

  for (const page of pages) {
    zipEntries[`files/${fileId}/pages/${page.id}.json`] = strToU8(JSON.stringify(page))
  }

  for (const component of components) {
    zipEntries[`files/${fileId}/components/${component.id}.json`] = strToU8(JSON.stringify(component))
  }

  const colors = buildColorLibrary(graph)
  if (colors) {
    zipEntries[`files/${fileId}/colors.json`] = strToU8(JSON.stringify(colors))
  }

  const media = buildMediaIndex(graph)
  for (const entry of media.entries) {
    zipEntries[`files/${fileId}/media/${entry.path}`] = entry.data
    zipEntries[`files/${fileId}/media/${entry.path}.json`] = strToU8(
      JSON.stringify(media.meta[entry.path])
    )
  }

  return zipSync(zipEntries)
}
