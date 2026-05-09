// Penpot binfile-v3 wire types.
// The format is undocumented; field names match Penpot 2.x source
// (penpot/backend/src/app/binfile/v3.clj). Unknown fields are preserved
// opaquely on round-trip via `pluginData`.

import type { Rect, Vector } from '#core/types'

export type PenpotUuid = string

export const PENPOT_ROOT_FRAME_ID: PenpotUuid = '00000000-0000-0000-0000-000000000000'

export type PenpotShapeType =
  | 'frame'
  | 'group'
  | 'rect'
  | 'circle'
  | 'path'
  | 'text'
  | 'bool'
  | 'image'
  | 'svg-raw'

export interface PenpotSelrect {
  x: number
  y: number
  width: number
  height: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface PenpotTransform {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

export interface PenpotFill {
  'fill-color'?: string
  'fill-opacity'?: number
  'fill-color-gradient'?: PenpotGradient
  'fill-image'?: PenpotImageFill
  'fill-color-ref-id'?: PenpotUuid
  'fill-color-ref-file'?: PenpotUuid
}

export interface PenpotGradientStop {
  color: string
  opacity?: number
  offset: number
}

export interface PenpotGradient {
  type: 'linear' | 'radial'
  'start-x'?: number
  'start-y'?: number
  'end-x'?: number
  'end-y'?: number
  width?: number
  stops: PenpotGradientStop[]
}

export interface PenpotImageFill {
  id: PenpotUuid
  name?: string
  width: number
  height: number
  mtype?: string
  'keep-aspect-ratio'?: boolean
}

export interface PenpotStroke {
  'stroke-color'?: string
  'stroke-opacity'?: number
  'stroke-width'?: number
  'stroke-alignment'?: 'inner' | 'outer' | 'center'
  'stroke-style'?: 'solid' | 'dashed' | 'dotted' | 'mixed' | 'none'
  'stroke-cap-start'?: string
  'stroke-cap-end'?: string
}

export interface PenpotShadow {
  id?: PenpotUuid
  style?: 'drop-shadow' | 'inner-shadow'
  color?: { color?: string; opacity?: number }
  offsetX?: number
  offsetY?: number
  blur?: number
  spread?: number
  hidden?: boolean
}

export interface PenpotBlur {
  id?: PenpotUuid
  type?: 'layer-blur'
  value?: number
  hidden?: boolean
}

export type PenpotConstraintH = 'left' | 'right' | 'leftright' | 'center' | 'scale'
export type PenpotConstraintV = 'top' | 'bottom' | 'topbottom' | 'center' | 'scale'

export interface PenpotPathCommand {
  command:
    | 'move-to'
    | 'line-to'
    | 'curve-to'
    | 'close-path'
  params?: {
    x?: number
    y?: number
    c1x?: number
    c1y?: number
    c2x?: number
    c2y?: number
  }
}

export interface PenpotTextLeaf {
  text: string
  'font-family'?: string
  'font-size'?: string
  'font-weight'?: string
  'font-style'?: string
  'text-align'?: string
  'text-decoration'?: string
  'text-transform'?: string
  'line-height'?: string
  'letter-spacing'?: string
  fills?: PenpotFill[]
}

export interface PenpotTextNode {
  type?: 'root' | 'paragraph-set' | 'paragraph'
  children?: Array<PenpotTextNode | PenpotTextLeaf>
  'font-family'?: string
  'font-size'?: string
  'font-weight'?: string
  'text-align'?: string
}

export interface PenpotShape {
  id: PenpotUuid
  type: PenpotShapeType
  name: string

  'parent-id'?: PenpotUuid
  'frame-id'?: PenpotUuid
  shapes?: PenpotUuid[]

  selrect?: PenpotSelrect
  points?: Vector[]
  transform?: PenpotTransform
  'transform-inverse'?: PenpotTransform

  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number

  fills?: PenpotFill[]
  strokes?: PenpotStroke[]
  shadow?: PenpotShadow[]
  blur?: PenpotBlur

  opacity?: number
  hidden?: boolean
  blocked?: boolean
  'blend-mode'?: string

  rx?: number
  ry?: number
  r1?: number
  r2?: number
  r3?: number
  r4?: number

  content?: PenpotTextNode | PenpotPathCommand[]

  'constraints-h'?: PenpotConstraintH
  'constraints-v'?: PenpotConstraintV

  layout?: 'flex' | 'grid'
  'layout-flex-dir'?: 'row' | 'column' | 'reverse-row' | 'reverse-column'
  'layout-wrap-type'?: 'wrap' | 'nowrap'
  'layout-justify-content'?: 'start' | 'center' | 'end' | 'space-between' | 'space-around' | 'space-evenly'
  'layout-align-items'?: 'start' | 'center' | 'end' | 'stretch'
  'layout-gap'?: { 'row-gap'?: number; 'column-gap'?: number }
  'layout-padding'?: { p1?: number; p2?: number; p3?: number; p4?: number }
  'layout-padding-type'?: 'simple' | 'multiple'
  'layout-item-h-sizing'?: 'fix' | 'auto' | 'fill'
  'layout-item-v-sizing'?: 'fix' | 'auto' | 'fill'

  'component-id'?: PenpotUuid
  'component-file'?: PenpotUuid
  'component-root'?: boolean
  'main-instance'?: boolean
  'shape-ref'?: PenpotUuid
  touched?: string[]

  'fill-image'?: PenpotImageFill

  'svg-attrs'?: Record<string, string>
  'svg-defs'?: Record<string, unknown>
  'svg-viewbox'?: Rect
  'svg-content'?: unknown
}

export interface PenpotPage {
  id: PenpotUuid
  name: string
  options?: Record<string, unknown>
  objects: Record<PenpotUuid, PenpotShape>
}

export interface PenpotFileEntry {
  id: PenpotUuid
  name: string
  features?: string[]
  'is-shared'?: boolean
}

export interface PenpotManifest {
  version: number
  type: string
  'generated-by'?: string
  files: PenpotFileEntry[]
  relations: unknown[]
}

export interface PenpotFileMeta {
  id: PenpotUuid
  name: string
  features?: string[]
  options?: {
    'pages-index'?: PenpotUuid[]
    [key: string]: unknown
  }
}

export interface PenpotComponent {
  id: PenpotUuid
  name: string
  path?: string
  'main-instance-id'?: PenpotUuid
  'main-instance-page'?: PenpotUuid
  objects: Record<PenpotUuid, PenpotShape>
}

export interface PenpotLibraryColor {
  id: PenpotUuid
  name: string
  color?: string
  opacity?: number
  gradient?: PenpotGradient
  path?: string
}

export interface PenpotMediaMeta {
  id: PenpotUuid
  name: string
  width: number
  height: number
  mtype: string
}
