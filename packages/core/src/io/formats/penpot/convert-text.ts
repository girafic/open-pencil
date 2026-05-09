import type { Fill, SceneNode } from '#core/scene-graph'

import type { PenpotFill, PenpotTextLeaf, PenpotTextNode } from './types'

export interface PenpotTextSummary {
  text: string
  fontFamily?: string
  fontSize?: number
  fontWeight?: number
  italic?: boolean
  textAlignHorizontal?: SceneNode['textAlignHorizontal']
}

function penpotAlignToHorizontal(a: string | undefined): SceneNode['textAlignHorizontal'] {
  if (a === 'center') return 'CENTER'
  if (a === 'right') return 'RIGHT'
  if (a === 'justify') return 'JUSTIFIED'
  return 'LEFT'
}

function visitTextLeaf(leaf: PenpotTextLeaf, summary: PenpotTextSummary): void {
  summary.text += leaf.text
  if (leaf['font-family']) summary.fontFamily ??= leaf['font-family']
  if (leaf['font-size']) summary.fontSize ??= Number.parseFloat(leaf['font-size'])
  if (leaf['font-weight']) summary.fontWeight ??= Number.parseInt(leaf['font-weight'], 10)
  if (leaf['font-style'] === 'italic') summary.italic ??= true
  if (leaf['text-align']) {
    summary.textAlignHorizontal ??= penpotAlignToHorizontal(leaf['text-align'])
  }
}

function visitTextNode(
  node: PenpotTextNode | PenpotTextLeaf,
  summary: PenpotTextSummary,
  isFirstChild: boolean
): void {
  if ('text' in node && typeof node.text === 'string') {
    visitTextLeaf(node, summary)
    return
  }
  const tn = node as PenpotTextNode
  if (tn['font-family']) summary.fontFamily ??= tn['font-family']
  if (tn['font-size']) summary.fontSize ??= Number.parseFloat(tn['font-size'])
  if (tn.children) {
    tn.children.forEach((child, i) => {
      if (tn.type === 'paragraph' && i === 0 && !isFirstChild) summary.text += '\n'
      visitTextNode(child, summary, i === 0)
    })
  }
}

function walkRootContent(content: PenpotTextNode, summary: PenpotTextSummary): void {
  if (content.type === 'root' && content.children) {
    let firstParagraph = true
    for (const ps of content.children) {
      const psNode = ps as PenpotTextNode
      const paragraphs = psNode.children ?? [ps]
      for (const para of paragraphs) {
        visitTextNode(para, summary, firstParagraph)
        firstParagraph = false
      }
    }
    return
  }
  visitTextNode(content, summary, true)
}

export function penpotTextContentToText(content: PenpotTextNode | undefined): PenpotTextSummary {
  const summary: PenpotTextSummary = { text: '' }
  if (content) walkRootContent(content, summary)
  return summary
}

function horizontalAlignToPenpot(align: SceneNode['textAlignHorizontal']): string {
  switch (align) {
    case 'CENTER':
      return 'center'
    case 'RIGHT':
      return 'right'
    case 'JUSTIFIED':
      return 'justify'
    default:
      return 'left'
  }
}

export function textNodeToPenpotContent(
  node: SceneNode,
  fillsForLeaves: PenpotFill[]
): PenpotTextNode {
  const align = horizontalAlignToPenpot(node.textAlignHorizontal)
  const paragraphs: PenpotTextNode[] = node.text.split('\n').map((line) => ({
    type: 'paragraph',
    'font-family': node.fontFamily,
    'font-size': String(node.fontSize),
    'text-align': align,
    children: [
      {
        text: line,
        'font-family': node.fontFamily,
        'font-size': String(node.fontSize),
        'font-weight': String(node.fontWeight),
        'font-style': node.italic ? 'italic' : 'normal',
        'text-align': align,
        fills: fillsForLeaves
      } as PenpotTextLeaf
    ]
  }))

  return {
    type: 'root',
    children: [{ type: 'paragraph-set', children: paragraphs }]
  }
}

export type { Fill }
