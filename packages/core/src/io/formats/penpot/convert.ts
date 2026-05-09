import { colorToHex, parseColor } from '#core/color'
import type { Color } from '#core/types'

import type {
  Effect,
  Fill,
  LayoutAlign,
  LayoutCounterAlign,
  LayoutMode,
  NodeType,
  SceneNode,
  Stroke
} from '#core/scene-graph'

import type {
  PenpotConstraintH,
  PenpotConstraintV,
  PenpotFill,
  PenpotShadow,
  PenpotShape,
  PenpotShapeType,
  PenpotStroke
} from './types'

const HEX_RE = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i

export function penpotColorToColor(hex: string | undefined, opacity?: number): Color {
  if (!hex) return { r: 0, g: 0, b: 0, a: opacity ?? 1 }
  const match = HEX_RE.exec(hex)
  if (match) {
    const c = parseColor(`#${match[1]}`)
    c.a = opacity ?? (match[2] ? Number.parseInt(match[2], 16) / 255 : 1)
    return c
  }
  const c = parseColor(hex)
  if (opacity !== undefined) c.a = opacity
  return c
}

export function colorToPenpotHex(color: Color): string {
  return colorToHex(color)
}

export function penpotShapeTypeToNodeType(t: PenpotShapeType): NodeType {
  switch (t) {
    case 'frame':
      return 'FRAME'
    case 'group':
      return 'GROUP'
    case 'rect':
      return 'RECTANGLE'
    case 'circle':
      return 'ELLIPSE'
    case 'path':
    case 'bool':
    case 'svg-raw':
      return 'VECTOR'
    case 'text':
      return 'TEXT'
    case 'image':
      return 'RECTANGLE'
    default:
      return 'RECTANGLE'
  }
}

export function nodeTypeToPenpotShapeType(node: SceneNode): PenpotShapeType {
  switch (node.type) {
    case 'FRAME':
    case 'CANVAS':
    case 'SECTION':
    case 'COMPONENT':
    case 'COMPONENT_SET':
    case 'INSTANCE':
      return 'frame'
    case 'GROUP':
      return 'group'
    case 'RECTANGLE':
    case 'ROUNDED_RECTANGLE':
      return 'rect'
    case 'ELLIPSE':
      return 'circle'
    case 'TEXT':
      return 'text'
    case 'VECTOR':
    case 'STAR':
    case 'POLYGON':
    case 'LINE':
      return 'path'
    default:
      return 'rect'
  }
}

export function penpotFillsToFills(fills: PenpotFill[] | undefined): Fill[] {
  if (!fills?.length) return []
  return fills.map((f): Fill => {
    if (f['fill-color-gradient']) {
      const g = f['fill-color-gradient']
      const stops = g.stops.map((s) => ({
        color: penpotColorToColor(s.color, s.opacity),
        position: s.offset
      }))
      return {
        type: g.type === 'radial' ? 'GRADIENT_RADIAL' : 'GRADIENT_LINEAR',
        color: stops[0]?.color ?? { r: 0, g: 0, b: 0, a: 1 },
        opacity: f['fill-opacity'] ?? 1,
        visible: true,
        gradientStops: stops
      }
    }
    if (f['fill-image']) {
      return {
        type: 'IMAGE',
        color: { r: 0, g: 0, b: 0, a: 1 },
        opacity: f['fill-opacity'] ?? 1,
        visible: true,
        imageHash: f['fill-image'].id,
        imageScaleMode: 'FILL'
      }
    }
    return {
      type: 'SOLID',
      color: penpotColorToColor(f['fill-color'], f['fill-opacity']),
      opacity: f['fill-opacity'] ?? 1,
      visible: true
    }
  })
}

export function fillsToPenpotFills(fills: Fill[]): PenpotFill[] {
  return fills
    .filter((f) => f.visible)
    .map((f): PenpotFill => {
      if (f.type === 'GRADIENT_LINEAR' || f.type === 'GRADIENT_RADIAL') {
        return {
          'fill-color-gradient': {
            type: f.type === 'GRADIENT_RADIAL' ? 'radial' : 'linear',
            'start-x': 0.5,
            'start-y': 0,
            'end-x': 0.5,
            'end-y': 1,
            width: 1,
            stops: (f.gradientStops ?? []).map((s) => ({
              color: colorToPenpotHex(s.color),
              opacity: s.color.a,
              offset: s.position
            }))
          },
          'fill-opacity': f.opacity
        }
      }
      if (f.type === 'IMAGE' && f.imageHash) {
        return {
          'fill-image': {
            id: f.imageHash,
            width: 0,
            height: 0,
            mtype: 'image/png'
          },
          'fill-opacity': f.opacity
        }
      }
      return {
        'fill-color': colorToPenpotHex(f.color),
        'fill-opacity': f.color.a * f.opacity
      }
    })
}

export function penpotStrokesToStrokes(strokes: PenpotStroke[] | undefined): Stroke[] {
  if (!strokes?.length) return []
  return strokes.map((s): Stroke => {
    let align: 'INSIDE' | 'CENTER' | 'OUTSIDE' = 'CENTER'
    if (s['stroke-alignment'] === 'inner') align = 'INSIDE'
    else if (s['stroke-alignment'] === 'outer') align = 'OUTSIDE'
    let dash: number[] = []
    if (s['stroke-style'] === 'dashed') dash = [4, 4]
    else if (s['stroke-style'] === 'dotted') dash = [1, 2]
    return {
      color: penpotColorToColor(s['stroke-color'], s['stroke-opacity']),
      weight: s['stroke-width'] ?? 1,
      opacity: s['stroke-opacity'] ?? 1,
      visible: true,
      align,
      dashPattern: dash
    }
  })
}

export function strokesToPenpotStrokes(strokes: Stroke[]): PenpotStroke[] {
  return strokes
    .filter((s) => s.visible)
    .map((s): PenpotStroke => {
      let alignment: 'inner' | 'outer' | 'center' = 'center'
      if (s.align === 'INSIDE') alignment = 'inner'
      else if (s.align === 'OUTSIDE') alignment = 'outer'
      let style: 'solid' | 'dashed' | 'dotted' = 'solid'
      const dashPattern = s.dashPattern ?? []
      if (dashPattern.length >= 2) {
        style = dashPattern[0] <= 1 ? 'dotted' : 'dashed'
      }
      return {
        'stroke-color': colorToPenpotHex(s.color),
        'stroke-opacity': s.color.a * s.opacity,
        'stroke-width': s.weight,
        'stroke-alignment': alignment,
        'stroke-style': style
      }
    })
}

export function penpotShadowsToEffects(shadows: PenpotShadow[] | undefined): Effect[] {
  if (!shadows?.length) return []
  return shadows.map((s): Effect => {
    const color = penpotColorToColor(s.color?.color, s.color?.opacity)
    return {
      type: s.style === 'inner-shadow' ? 'INNER_SHADOW' : 'DROP_SHADOW',
      color,
      offset: { x: s.offsetX ?? 0, y: s.offsetY ?? 0 },
      radius: s.blur ?? 0,
      spread: s.spread ?? 0,
      visible: !s.hidden
    }
  })
}

export function effectsToPenpotShadows(effects: Effect[]): PenpotShadow[] {
  return effects
    .filter((e) => e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW')
    .map((e): PenpotShadow => ({
      style: e.type === 'INNER_SHADOW' ? 'inner-shadow' : 'drop-shadow',
      color: { color: colorToPenpotHex(e.color), opacity: e.color.a },
      offsetX: e.offset.x,
      offsetY: e.offset.y,
      blur: e.radius,
      spread: e.spread,
      hidden: !e.visible
    }))
}

export function effectsToPenpotBlur(effects: Effect[]): PenpotShape['blur'] | undefined {
  const blur = effects.find((e) => e.type === 'LAYER_BLUR' || e.type === 'BACKGROUND_BLUR')
  if (!blur) return undefined
  return { type: 'layer-blur', value: blur.radius, hidden: !blur.visible }
}

export function penpotConstraintHToConstraint(c: PenpotConstraintH | undefined): SceneNode['horizontalConstraint'] {
  switch (c) {
    case 'right':
      return 'MAX'
    case 'leftright':
      return 'STRETCH'
    case 'center':
      return 'CENTER'
    case 'scale':
      return 'SCALE'
    default:
      return 'MIN'
  }
}

export function penpotConstraintVToConstraint(c: PenpotConstraintV | undefined): SceneNode['verticalConstraint'] {
  switch (c) {
    case 'bottom':
      return 'MAX'
    case 'topbottom':
      return 'STRETCH'
    case 'center':
      return 'CENTER'
    case 'scale':
      return 'SCALE'
    default:
      return 'MIN'
  }
}

export function constraintToPenpotH(c: SceneNode['horizontalConstraint']): PenpotConstraintH {
  switch (c) {
    case 'MAX':
      return 'right'
    case 'STRETCH':
      return 'leftright'
    case 'CENTER':
      return 'center'
    case 'SCALE':
      return 'scale'
    default:
      return 'left'
  }
}

export function constraintToPenpotV(c: SceneNode['verticalConstraint']): PenpotConstraintV {
  switch (c) {
    case 'MAX':
      return 'bottom'
    case 'STRETCH':
      return 'topbottom'
    case 'CENTER':
      return 'center'
    case 'SCALE':
      return 'scale'
    default:
      return 'top'
  }
}

export function penpotLayoutToLayoutMode(s: PenpotShape): LayoutMode {
  if (s.layout === 'grid') return 'GRID'
  if (s.layout === 'flex') {
    const dir = s['layout-flex-dir']
    return dir === 'column' || dir === 'reverse-column' ? 'VERTICAL' : 'HORIZONTAL'
  }
  return 'NONE'
}

export function layoutModeToPenpot(node: SceneNode): {
  layout?: PenpotShape['layout']
  'layout-flex-dir'?: PenpotShape['layout-flex-dir']
} {
  if (node.layoutMode === 'GRID') return { layout: 'grid' }
  if (node.layoutMode === 'HORIZONTAL') return { layout: 'flex', 'layout-flex-dir': 'row' }
  if (node.layoutMode === 'VERTICAL') return { layout: 'flex', 'layout-flex-dir': 'column' }
  return {}
}

export function penpotJustifyToAlign(v: PenpotShape['layout-justify-content']): LayoutAlign {
  switch (v) {
    case 'center':
      return 'CENTER'
    case 'end':
      return 'MAX'
    case 'space-between':
    case 'space-around':
    case 'space-evenly':
      return 'SPACE_BETWEEN'
    default:
      return 'MIN'
  }
}

export function alignToPenpotJustify(a: LayoutAlign): PenpotShape['layout-justify-content'] {
  switch (a) {
    case 'CENTER':
      return 'center'
    case 'MAX':
      return 'end'
    case 'SPACE_BETWEEN':
      return 'space-between'
    default:
      return 'start'
  }
}

export function penpotAlignItemsToCounter(v: PenpotShape['layout-align-items']): LayoutCounterAlign {
  switch (v) {
    case 'center':
      return 'CENTER'
    case 'end':
      return 'MAX'
    case 'stretch':
      return 'STRETCH'
    default:
      return 'MIN'
  }
}

export function counterToPenpotAlignItems(a: LayoutCounterAlign): PenpotShape['layout-align-items'] {
  switch (a) {
    case 'CENTER':
      return 'center'
    case 'MAX':
      return 'end'
    case 'STRETCH':
      return 'stretch'
    default:
      return 'start'
  }
}

export {
  pathCommandsToVectorNetwork,
  vectorNetworkToPathCommands
} from './convert-paths'

export {
  penpotTextContentToText,
  textNodeToPenpotContent,
  type PenpotTextSummary
} from './convert-text'
