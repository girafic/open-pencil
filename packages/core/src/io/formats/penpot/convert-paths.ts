import type { VectorNetwork } from '#core/scene-graph'

import type { PenpotPathCommand } from './types'

interface PathBuildState {
  network: VectorNetwork
  loops: number[][]
  currentLoop: number[]
  subPathStartVertex: number
  lastVertex: number
}

function appendStraightSegment(state: PathBuildState, fromIdx: number, toIdx: number): void {
  state.network.segments.push({
    start: fromIdx,
    end: toIdx,
    tangentStart: { x: 0, y: 0 },
    tangentEnd: { x: 0, y: 0 }
  })
  state.currentLoop.push(state.network.segments.length - 1)
}

function applyMoveTo(state: PathBuildState, p: PenpotPathCommand['params']): void {
  if (state.currentLoop.length > 0) state.loops.push(state.currentLoop)
  state.currentLoop = []
  state.network.vertices.push({ x: p?.x ?? 0, y: p?.y ?? 0 })
  state.lastVertex = state.network.vertices.length - 1
  state.subPathStartVertex = state.lastVertex
}

function applyLineTo(state: PathBuildState, p: PenpotPathCommand['params']): void {
  state.network.vertices.push({ x: p?.x ?? 0, y: p?.y ?? 0 })
  const newVertex = state.network.vertices.length - 1
  if (state.lastVertex >= 0) appendStraightSegment(state, state.lastVertex, newVertex)
  state.lastVertex = newVertex
}

function applyCurveTo(state: PathBuildState, p: PenpotPathCommand['params']): void {
  state.network.vertices.push({ x: p?.x ?? 0, y: p?.y ?? 0 })
  const newVertex = state.network.vertices.length - 1
  if (state.lastVertex >= 0) {
    const startVertex = state.network.vertices[state.lastVertex]
    const endVertex = state.network.vertices[newVertex]
    state.network.segments.push({
      start: state.lastVertex,
      end: newVertex,
      tangentStart: { x: (p?.c1x ?? 0) - startVertex.x, y: (p?.c1y ?? 0) - startVertex.y },
      tangentEnd: { x: (p?.c2x ?? 0) - endVertex.x, y: (p?.c2y ?? 0) - endVertex.y }
    })
    state.currentLoop.push(state.network.segments.length - 1)
  }
  state.lastVertex = newVertex
}

function applyClosePath(state: PathBuildState): void {
  if (
    state.lastVertex >= 0 &&
    state.subPathStartVertex >= 0 &&
    state.lastVertex !== state.subPathStartVertex
  ) {
    appendStraightSegment(state, state.lastVertex, state.subPathStartVertex)
  }
  if (state.currentLoop.length > 0) {
    state.loops.push(state.currentLoop)
    state.currentLoop = []
  }
  state.lastVertex = state.subPathStartVertex
}

export function pathCommandsToVectorNetwork(commands: PenpotPathCommand[]): VectorNetwork {
  const state: PathBuildState = {
    network: { vertices: [], segments: [], regions: [] },
    loops: [],
    currentLoop: [],
    subPathStartVertex: -1,
    lastVertex: -1
  }
  if (!commands.length) return state.network

  for (const cmd of commands) {
    if (cmd.command === 'move-to') applyMoveTo(state, cmd.params)
    else if (cmd.command === 'line-to') applyLineTo(state, cmd.params)
    else if (cmd.command === 'curve-to') applyCurveTo(state, cmd.params)
    else applyClosePath(state)
  }
  if (state.currentLoop.length > 0) state.loops.push(state.currentLoop)

  if (state.loops.length > 0) {
    state.network.regions.push({ windingRule: 'NONZERO', loops: state.loops })
  }
  return state.network
}

function emitSegmentCommand(
  network: VectorNetwork,
  segIdx: number,
  commands: PenpotPathCommand[]
): void {
  const seg = network.segments[segIdx]
  const start = network.vertices[seg.start]
  const end = network.vertices[seg.end]
  const t1 = seg.tangentStart
  const t2 = seg.tangentEnd
  const isLine =
    Math.abs(t1.x) < 0.001 &&
    Math.abs(t1.y) < 0.001 &&
    Math.abs(t2.x) < 0.001 &&
    Math.abs(t2.y) < 0.001
  if (isLine) {
    commands.push({ command: 'line-to', params: { x: end.x, y: end.y } })
    return
  }
  commands.push({
    command: 'curve-to',
    params: {
      c1x: start.x + t1.x,
      c1y: start.y + t1.y,
      c2x: end.x + t2.x,
      c2y: end.y + t2.y,
      x: end.x,
      y: end.y
    }
  })
}

export function vectorNetworkToPathCommands(network: VectorNetwork): PenpotPathCommand[] {
  const commands: PenpotPathCommand[] = []
  if (!network.vertices.length) return commands

  const visitedSegments = new Set<number>()

  for (const region of network.regions) {
    for (const loop of region.loops) {
      if (loop.length === 0) continue
      const firstSeg = network.segments[loop[0]]
      const startV = network.vertices[firstSeg.start]
      commands.push({ command: 'move-to', params: { x: startV.x, y: startV.y } })
      for (const segIdx of loop) {
        emitSegmentCommand(network, segIdx, commands)
        visitedSegments.add(segIdx)
      }
      commands.push({ command: 'close-path' })
    }
  }

  for (let i = 0; i < network.segments.length; i++) {
    if (visitedSegments.has(i)) continue
    const seg = network.segments[i]
    const startV = network.vertices[seg.start]
    commands.push({ command: 'move-to', params: { x: startV.x, y: startV.y } })
    emitSegmentCommand(network, i, commands)
    visitedSegments.add(i)
  }

  return commands
}
