<script lang="ts">
  import { onDestroy } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { tweened } from 'svelte/motion';
  import type { GitCommandFlow, GitFlowNode } from '$lib/git-sim/engine';

  type Language = 'pl' | 'en';

  interface PositionedNode extends GitFlowNode {
    x: number;
    y: number;
    column: number;
  }

  interface PositionedEdge {
    id: string;
    path: string;
    label: string;
    labelX: number;
    labelY: number;
    fromId: string;
    toId: string;
  }

  interface CameraState {
    x: number;
    y: number;
    scale: number;
  }

  export let flow: GitCommandFlow | null = null;
  export let highlightNodeIds: string[] = [];
  export let language: Language = 'pl';
  export let cameraTourEnabled = true;

  const NODE_WIDTH = 176;
  const NODE_HEIGHT = 60;
  const COLUMN_GAP = 210;
  const ROW_GAP = 92;
  const X_PADDING = 36;
  const Y_PADDING = 32;

  const CAMERA_PADDING = 84;
  const CAMERA_ZOOM_MIN = 1;
  const CAMERA_ZOOM_MAX = 1.58;
  const CAMERA_TRANSITION_MS = 620;

  const kindOrder: Record<GitFlowNode['kind'], number> = {
    'working-file': 0,
    blob: 1,
    index: 2,
    tree: 3,
    commit: 4,
    merge: 4,
    ref: 5,
    branch: 5,
    head: 6,
    status: 7
  };

  const camera = tweened<CameraState>(
    {
      x: 0,
      y: 0,
      scale: 1
    },
    {
      duration: CAMERA_TRANSITION_MS,
      easing: cubicOut
    }
  );

  let prefersReducedMotion = false;
  let disposeMotionListener: (() => void) | null = null;

  if (typeof window !== 'undefined') {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const applyPreference = (): void => {
      prefersReducedMotion = mediaQuery.matches;
    };

    applyPreference();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', applyPreference);
      disposeMotionListener = () => {
        mediaQuery.removeEventListener('change', applyPreference);
      };
    } else {
      mediaQuery.addListener(applyPreference);
      disposeMotionListener = () => {
        mediaQuery.removeListener(applyPreference);
      };
    }
  }

  onDestroy(() => {
    disposeMotionListener?.();
    disposeMotionListener = null;
  });

  $: activeIds = new Set(highlightNodeIds);
  $: positionedNodes = layoutNodes(flow?.nodes ?? []);
  $: byId = new Map(positionedNodes.map((node) => [node.id, node]));
  $: positionedEdges = layoutEdges(flow?.edges ?? []);

  $: sceneWidth =
    positionedNodes.length > 0
      ? Math.max(
          780,
          Math.max(...positionedNodes.map((node) => node.x + NODE_WIDTH)) + X_PADDING
        )
      : 780;
  $: sceneHeight =
    positionedNodes.length > 0
      ? Math.max(
          320,
          Math.max(...positionedNodes.map((node) => node.y + NODE_HEIGHT)) + Y_PADDING
        )
      : 320;

  $: cameraTarget = computeCameraTarget();
  $: camera.set(cameraTarget, {
    duration: prefersReducedMotion ? 0 : CAMERA_TRANSITION_MS,
    easing: cubicOut
  });

  function layoutNodes(nodes: GitFlowNode[]): PositionedNode[] {
    const lanes = new Map<number, GitFlowNode[]>();

    for (const node of nodes) {
      const lane = kindOrder[node.kind] ?? 8;
      const laneNodes = lanes.get(lane);
      if (laneNodes) {
        laneNodes.push(node);
      } else {
        lanes.set(lane, [node]);
      }
    }

    const output: PositionedNode[] = [];
    const sortedLanes = [...lanes.entries()].sort((a, b) => a[0] - b[0]);

    for (const [lane, laneNodes] of sortedLanes) {
      for (const [row, node] of laneNodes.entries()) {
        output.push({
          ...node,
          x: X_PADDING + lane * COLUMN_GAP,
          y: Y_PADDING + row * ROW_GAP,
          column: lane
        });
      }
    }

    return output;
  }

  function layoutEdges(edges: GitCommandFlow['edges']): PositionedEdge[] {
    const output: PositionedEdge[] = [];

    for (const [index, edge] of edges.entries()) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);

      if (!from || !to) {
        continue;
      }

      const startX = from.x + NODE_WIDTH;
      const startY = from.y + NODE_HEIGHT / 2;
      const endX = to.x;
      const endY = to.y + NODE_HEIGHT / 2;
      const horizontal = Math.max(44, Math.abs(endX - startX) * 0.42);
      const path = `M ${startX} ${startY} C ${startX + horizontal} ${startY}, ${endX - horizontal} ${endY}, ${endX} ${endY}`;

      output.push({
        id: `${edge.from}->${edge.to}-${index}`,
        path,
        label: language === 'pl' ? edge.labelPl : edge.labelEn,
        labelX: (startX + endX) / 2,
        labelY: (startY + endY) / 2 - 9,
        fromId: edge.from,
        toId: edge.to
      });
    }

    return output;
  }

  function computeCameraTarget(): CameraState {
    if (!cameraTourEnabled || positionedNodes.length === 0) {
      return {
        x: 0,
        y: 0,
        scale: 1
      };
    }

    const focusNodes = positionedNodes.filter((node) => activeIds.has(node.id));
    const targetNodes = focusNodes.length > 0 ? focusNodes : positionedNodes;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of targetNodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + NODE_WIDTH);
      maxY = Math.max(maxY, node.y + NODE_HEIGHT);
    }

    const focusWidth = maxX - minX + CAMERA_PADDING * 2;
    const focusHeight = maxY - minY + CAMERA_PADDING * 2;
    const zoomFromWidth = sceneWidth / focusWidth;
    const zoomFromHeight = sceneHeight / focusHeight;
    const unclampedScale = Math.min(zoomFromWidth, zoomFromHeight);
    const scale = clamp(unclampedScale, CAMERA_ZOOM_MIN, CAMERA_ZOOM_MAX);

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    let x = sceneWidth / 2 - centerX * scale;
    let y = sceneHeight / 2 - centerY * scale;

    const minTranslateX = sceneWidth - sceneWidth * scale;
    const minTranslateY = sceneHeight - sceneHeight * scale;

    x = clamp(x, minTranslateX, 0);
    y = clamp(y, minTranslateY, 0);

    return {
      x,
      y,
      scale
    };
  }

  function nodeClass(node: PositionedNode): string {
    const active = activeIds.has(node.id);
    return `scene-node kind-${node.kind}${active ? ' active' : ''}`;
  }

  function edgeClass(edge: PositionedEdge): string {
    const active = activeIds.has(edge.fromId) || activeIds.has(edge.toId);
    return `scene-edge${active ? ' active' : ''}`;
  }

  function clipLabel(value: string, max = 20): string {
    if (value.length <= max) {
      return value;
    }

    return `${value.slice(0, max - 1)}...`;
  }

  function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
</script>

{#if flow}
  <div class="cinema-root">
    <div class="cinema-meta">
      <span class="mono">{flow.command}</span>
      <span>{language === 'pl' ? flow.summaryPl : flow.summaryEn}</span>
      <span class={`camera-pill ${cameraTourEnabled ? 'on' : 'off'}`}>
        {cameraTourEnabled
          ? language === 'pl'
            ? 'Camera Tour: ON'
            : 'Camera Tour: ON'
          : language === 'pl'
            ? 'Camera Tour: OFF'
            : 'Camera Tour: OFF'}
      </span>
    </div>

    <div class="cinema-stage" role="img" aria-label="Animated object graph for current git command">
      <svg viewBox={`0 0 ${sceneWidth} ${sceneHeight}`} preserveAspectRatio="xMinYMin meet">
        <defs>
          <linearGradient id="flow-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="rgba(6, 18, 32, 0.95)" />
            <stop offset="100%" stop-color="rgba(11, 29, 46, 0.95)" />
          </linearGradient>
          <linearGradient id="flow-scan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="rgba(65, 219, 200, 0)" />
            <stop offset="50%" stop-color="rgba(65, 219, 200, 0.22)" />
            <stop offset="100%" stop-color="rgba(65, 219, 200, 0)" />
          </linearGradient>
          <marker
            id="flow-arrow"
            markerWidth="9"
            markerHeight="7"
            refX="8"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 9 3.5, 0 7" fill="rgba(129, 206, 234, 0.92)" />
          </marker>
        </defs>

        <rect class="scene-bg" x="0" y="0" width={sceneWidth} height={sceneHeight}></rect>
        <rect class="scene-scan" x="0" y="0" width={sceneWidth / 2} height={sceneHeight}></rect>

        <g
          class="camera-layer"
          transform={`translate(${$camera.x} ${$camera.y}) scale(${$camera.scale})`}
        >
          {#each positionedEdges as edge (edge.id)}
            <path
              d={edge.path}
              class={edgeClass(edge)}
              marker-end="url(#flow-arrow)"
            ></path>
            <text x={edge.labelX} y={edge.labelY} class="edge-label">{edge.label}</text>
          {/each}

          {#each positionedNodes as node (node.id)}
            <g class={nodeClass(node)} style={`transform: translate(${node.x}px, ${node.y}px)`}>
              <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="13" ry="13"></rect>
              <text x="12" y="24" class="node-title">{clipLabel(node.label)}</text>
              {#if node.hash}
                <text x="12" y="44" class="node-hash">{node.hash.slice(0, 7)}</text>
              {/if}
            </g>
          {/each}
        </g>
      </svg>
    </div>
  </div>
{/if}

<style>
  .cinema-root {
    border: 1px solid rgba(132, 191, 223, 0.22);
    border-radius: 14px;
    background: rgba(3, 12, 24, 0.62);
    padding: 0.54rem;
  }

  .cinema-meta {
    margin-bottom: 0.44rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.52rem;
    align-items: center;
    color: var(--muted);
  }

  .camera-pill {
    border: 1px solid rgba(132, 191, 223, 0.45);
    border-radius: 999px;
    padding: 0.08rem 0.5rem;
    font-size: 0.74rem;
    letter-spacing: 0.03em;
  }

  .camera-pill.on {
    border-color: rgba(65, 219, 200, 0.74);
    color: rgba(215, 255, 247, 0.95);
    background: rgba(65, 219, 200, 0.2);
  }

  .camera-pill.off {
    border-color: rgba(255, 198, 109, 0.72);
    color: rgba(255, 237, 204, 0.9);
    background: rgba(255, 198, 109, 0.16);
  }

  .cinema-stage {
    border: 1px solid rgba(132, 191, 223, 0.3);
    border-radius: 12px;
    overflow: auto;
    background: rgba(2, 8, 16, 0.72);
  }

  svg {
    width: 100%;
    min-width: 760px;
    height: auto;
    display: block;
  }

  .scene-bg {
    fill: url(#flow-bg);
  }

  .scene-scan {
    fill: url(#flow-scan);
    animation: scene-scan 2.8s linear infinite;
  }

  .camera-layer {
    transform-origin: 0 0;
  }

  .scene-edge {
    fill: none;
    stroke: rgba(132, 191, 223, 0.66);
    stroke-width: 2;
    stroke-dasharray: 8 6;
    animation: edge-flow 1.2s linear infinite;
    transition: stroke 0.25s ease, stroke-width 0.25s ease;
  }

  .scene-edge.active {
    stroke: rgba(65, 219, 200, 0.95);
    stroke-width: 2.8;
  }

  .edge-label {
    fill: rgba(181, 218, 239, 0.88);
    font-size: 11px;
    text-anchor: middle;
    pointer-events: none;
  }

  .scene-node {
    transition: transform 0.52s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.42s ease;
    opacity: 0.9;
  }

  .scene-node rect {
    fill: rgba(7, 19, 33, 0.86);
    stroke: rgba(132, 191, 223, 0.45);
    stroke-width: 1.5;
    transition: fill 0.3s ease, stroke 0.3s ease, filter 0.3s ease;
  }

  .scene-node.active {
    opacity: 1;
  }

  .scene-node.active rect {
    stroke: rgba(65, 219, 200, 0.95);
    filter: drop-shadow(0 0 9px rgba(65, 219, 200, 0.26));
    animation: node-pulse 0.95s ease;
  }

  .node-title {
    fill: rgba(234, 245, 255, 0.96);
    font-size: 13px;
    font-weight: 600;
  }

  .node-hash {
    fill: rgba(168, 196, 217, 0.94);
    font-size: 12px;
  }

  .kind-blob rect {
    fill: rgba(78, 168, 222, 0.2);
    stroke: rgba(78, 168, 222, 0.76);
  }

  .kind-tree rect {
    fill: rgba(255, 209, 102, 0.18);
    stroke: rgba(255, 209, 102, 0.72);
  }

  .kind-commit rect,
  .kind-merge rect {
    fill: rgba(128, 237, 153, 0.18);
    stroke: rgba(128, 237, 153, 0.72);
  }

  .kind-index rect {
    fill: rgba(255, 198, 109, 0.2);
    stroke: rgba(255, 198, 109, 0.76);
  }

  .kind-ref rect,
  .kind-branch rect,
  .kind-head rect {
    fill: rgba(193, 167, 255, 0.16);
    stroke: rgba(193, 167, 255, 0.74);
  }

  @keyframes edge-flow {
    from {
      stroke-dashoffset: 18;
    }

    to {
      stroke-dashoffset: 0;
    }
  }

  @keyframes scene-scan {
    from {
      transform: translateX(-100%);
    }

    to {
      transform: translateX(210%);
    }
  }

  @keyframes node-pulse {
    0% {
      transform: scale(0.98);
    }

    50% {
      transform: scale(1.02);
    }

    100% {
      transform: scale(1);
    }
  }

  @media (max-width: 900px) {
    svg {
      min-width: 640px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .scene-node,
    .scene-edge,
    .scene-scan {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
