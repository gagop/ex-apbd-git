<script lang="ts">
  import {
    GitSimulator,
    type CommitObject,
    type GitObjectType,
    type GitRepoState,
    type GitStatus,
    type StoredGitObject
  } from '$lib/git-sim/engine';

  type LessonId = 'hashing' | 'repo';

  interface DemoTreeEntry {
    id: number;
    mode: '100644' | '40000';
    kind: 'blob' | 'tree';
    name: string;
    hash: string;
  }

  interface GraphVisualNode {
    id: string;
    hash: string;
    kind: 'commit' | 'tree' | 'blob';
    label: string;
    x: number;
    y: number;
    depth: number;
  }

  interface GraphVisualEdge {
    id: string;
    fromId: string;
    toId: string;
    label: string;
    path: string;
    labelX: number;
    labelY: number;
  }

  interface GraphVisualData {
    nodes: GraphVisualNode[];
    edges: GraphVisualEdge[];
    width: number;
    height: number;
  }

  const simulator = new GitSimulator();

  let activeLesson: LessonId = 'hashing';
  let busy = false;
  let errorMessage = '';

  let repoState: GitRepoState = simulator.getState();
  let repoCommitMessage = 'Initial snapshot';
  let selectedRepoPath = '';
  let repoEditorDraft = '';
  let newRepoFilePath = 'src/new-file.js';
  let newRepoFileContent = 'export const value = 1;\n';
  let showObjectGraphScreen = false;
  let selectedCommitHash = '';
  let selectedGraphObjectHash = '';
  let expandedTreeNodeIds: string[] = [];

  let blobBody = 'Hello from blob\n';
  let treeEntries: DemoTreeEntry[] = [
    {
      id: 1,
      mode: '100644',
      kind: 'blob',
      name: 'README.md',
      hash: 'b4f43f8dbf75a3cfe2c4dc11f5f2f9a95e8a3cd1'
    },
    {
      id: 2,
      mode: '100644',
      kind: 'blob',
      name: 'src/app.js',
      hash: 'f1b9f8b3960f85e7429f5f67e9f31fd3f4e70516'
    }
  ];
  let nextTreeEntryId = 3;

  let useComputedTreeHash = true;
  let commitTreeHashInput = '0000000000000000000000000000000000000000';
  let commitParentHash = '';
  let commitMessage = 'Demo commit';
  let commitAuthor = 'student <student@example.com>';
  let commitTimestamp = '2026-03-04T10:00:00Z';

  let blobHash = '';
  let treeHash = '';
  let commitHash = '';
  let blobPayload = '';
  let treePayload = '';
  let commitPayload = '';

  let hashRunVersion = 0;

  $: workingPaths = Object.keys(repoState.workingTree).sort((a, b) => a.localeCompare(b));
  $: repoStatus = repoState.lastStatus;
  $: repoObjects = Object.values(repoState.objects).sort((a, b) => b.createdAt - a.createdAt);
  $: repoCommits = repoObjects
    .filter((object): object is CommitObject => object.type === 'commit')
    .sort((a, b) => b.createdAt - a.createdAt);
  $: selectedCommit = resolveSelectedCommit(selectedCommitHash);
  $: selectedGraphObject = selectedGraphObjectHash ? repoState.objects[selectedGraphObjectHash] ?? null : null;
  $: visualGraph = selectedCommit ? buildVisualGraph(selectedCommit, expandedTreeNodeIds) : emptyVisualGraph();
  $: visualGraphViewBox = `0 0 ${visualGraph.width} ${visualGraph.height}`;

  $: if (selectedRepoPath && !(selectedRepoPath in repoState.workingTree)) {
    selectedRepoPath = '';
    repoEditorDraft = '';
  }

  $: if (!selectedRepoPath && workingPaths.length > 0) {
    selectedRepoPath = workingPaths[0];
    repoEditorDraft = repoState.workingTree[selectedRepoPath] ?? '';
  }

  $: if (selectedCommitHash) {
    const object = repoState.objects[selectedCommitHash];
    if (!object || object.type !== 'commit') {
      selectedCommitHash = '';
      selectedGraphObjectHash = '';
      expandedTreeNodeIds = [];
    }
  }

  $: if (showObjectGraphScreen && !selectedCommitHash && repoCommits.length > 0) {
    selectCommit(repoCommits[0].hash);
  }

  $: void recomputeLesson1({
    blobBody,
    treeEntries,
    useComputedTreeHash,
    commitTreeHashInput,
    commitParentHash,
    commitAuthor,
    commitTimestamp,
    commitMessage
  });

  async function recomputeLesson1(inputs: {
    blobBody: string;
    treeEntries: DemoTreeEntry[];
    useComputedTreeHash: boolean;
    commitTreeHashInput: string;
    commitParentHash: string;
    commitAuthor: string;
    commitTimestamp: string;
    commitMessage: string;
  }): Promise<void> {
    const version = ++hashRunVersion;

    const blobRaw = inputs.blobBody;
    const treeRaw = buildTreeRaw(inputs.treeEntries);

    const nextBlobHash = await hashGitObject('blob', blobRaw);
    const nextTreeHash = await hashGitObject('tree', treeRaw);

    const effectiveTreeHash = inputs.useComputedTreeHash ? nextTreeHash : normalizeHash(inputs.commitTreeHashInput);
    const commitRaw = buildCommitRaw(
      effectiveTreeHash,
      inputs.commitParentHash,
      inputs.commitAuthor,
      inputs.commitTimestamp,
      inputs.commitMessage
    );
    const nextCommitHash = await hashGitObject('commit', commitRaw);

    if (version !== hashRunVersion) {
      return;
    }

    blobHash = nextBlobHash;
    treeHash = nextTreeHash;
    commitHash = nextCommitHash;

    blobPayload = formatObjectPayload('blob', blobRaw);
    treePayload = formatObjectPayload('tree', treeRaw);
    commitPayload = formatObjectPayload('commit', commitRaw);
  }

  function buildTreeRaw(entries: DemoTreeEntry[]): string {
    return entries
      .filter((entry) => entry.name.trim().length > 0)
      .map((entry) => `${entry.mode} ${entry.kind} ${normalizeHash(entry.hash)} ${entry.name.trim()}`)
      .join('\n');
  }

  function buildCommitRaw(
    treeHashValue: string,
    parentHashValue: string,
    authorValue: string,
    timestampValue: string,
    messageValue: string
  ): string {
    const parent = normalizeOptionalHash(parentHashValue);
    const author = authorValue.trim() || 'student <student@example.com>';
    const timestamp = timestampValue.trim() || new Date().toISOString();
    const body = messageValue.trim() || 'Demo commit';

    return [
      `tree ${treeHashValue}`,
      parent ? `parent ${parent}` : '',
      `author ${author} ${timestamp}`,
      `committer ${author} ${timestamp}`,
      '',
      body
    ]
      .filter((line) => line.length > 0)
      .join('\n');
  }

  function normalizeHash(hash: string): string {
    const cleaned = hash.toLowerCase().replace(/[^0-9a-f]/g, '');
    return cleaned.padEnd(40, '0').slice(0, 40);
  }

  function normalizeOptionalHash(hash: string): string {
    const cleaned = hash.trim();
    if (!cleaned) {
      return '';
    }

    return normalizeHash(cleaned);
  }

  async function hashGitObject(type: GitObjectType, raw: string): Promise<string> {
    const encoder = new TextEncoder();
    const payload = `${type} ${encoder.encode(raw).length}\u0000${raw}`;
    const digest = await crypto.subtle.digest('SHA-1', encoder.encode(payload));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function formatObjectPayload(type: GitObjectType, raw: string): string {
    const size = new TextEncoder().encode(raw).length;
    return `${type} ${size}\\0${raw}`;
  }

  function escapeNulls(text: string): string {
    return text.replaceAll('\u0000', '\\0');
  }

  function objectStorePath(hash: string): string {
    return `.git/objects/${hash.slice(0, 2)}/${hash.slice(2)}`;
  }

  function shortHash(hash: string): string {
    return hash.slice(0, 7);
  }

  function payloadFromStoredObject(object: StoredGitObject): string {
    return `${object.type} ${object.size}\\0${object.raw}`;
  }

  function resolveSelectedCommit(hash: string): CommitObject | null {
    if (!hash) {
      return null;
    }

    const object = repoState.objects[hash];
    if (!object || object.type !== 'commit') {
      return null;
    }

    return object;
  }

  function openObjectGraphScreen(): void {
    showObjectGraphScreen = true;

    if (!selectedCommitHash && repoCommits.length > 0) {
      selectCommit(repoCommits[0].hash);
    }
  }

  function closeObjectGraphScreen(): void {
    showObjectGraphScreen = false;
  }

  function selectCommit(commitHash: string): void {
    const object = repoState.objects[commitHash];
    if (!object || object.type !== 'commit') {
      return;
    }

    selectedCommitHash = commitHash;
    selectedGraphObjectHash = commitHash;
    expandedTreeNodeIds = [`tree:${object.tree}:/`];
  }

  function selectGraphObject(hash: string): void {
    if (!(hash in repoState.objects)) {
      return;
    }

    selectedGraphObjectHash = hash;
  }

  function isTreeExpanded(nodeId: string): boolean {
    return expandedTreeNodeIds.includes(nodeId);
  }

  function toggleTree(nodeId: string): void {
    if (isTreeExpanded(nodeId)) {
      expandedTreeNodeIds = expandedTreeNodeIds.filter((item) => item !== nodeId);
      return;
    }

    expandedTreeNodeIds = [...expandedTreeNodeIds, nodeId];
  }

  function onGraphNodeClick(node: GraphVisualNode): void {
    selectGraphObject(node.hash);

    if (node.kind === 'tree') {
      toggleTree(node.id);
    }
  }

  function collectTreeNodeIdsForCommit(commit: CommitObject): string[] {
    const nodeIds: string[] = [];

    const walk = (treeHash: string, basePath: string): void => {
      const nodeId = `tree:${treeHash}:${basePath || '/'}`;
      nodeIds.push(nodeId);

      const object = repoState.objects[treeHash];
      if (!object || object.type !== 'tree') {
        return;
      }

      for (const entry of object.entries) {
        if (entry.kind !== 'tree') {
          continue;
        }

        const childPath = basePath ? `${basePath}/${entry.name}` : entry.name;
        walk(entry.hash, childPath);
      }
    };

    walk(commit.tree, '');
    return nodeIds;
  }

  function expandAllTrees(): void {
    if (!selectedCommit) {
      return;
    }

    expandedTreeNodeIds = collectTreeNodeIdsForCommit(selectedCommit);
  }

  function collapseTrees(): void {
    if (!selectedCommit) {
      return;
    }

    expandedTreeNodeIds = [`tree:${selectedCommit.tree}:/`];
  }

  function onTreeActionClick(event: MouseEvent, nodeId: string): void {
    event.stopPropagation();
    toggleTree(nodeId);
  }

  function onTreeActionKeydown(event: KeyboardEvent, nodeId: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    toggleTree(nodeId);
  }

  function onGraphNodeKeydown(event: KeyboardEvent, node: GraphVisualNode): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    onGraphNodeClick(node);
  }

  function emptyVisualGraph(): GraphVisualData {
    return {
      nodes: [],
      edges: [],
      width: 920,
      height: 440
    };
  }

  function buildVisualGraph(commit: CommitObject, expandedNodeIds: string[]): GraphVisualData {
    const nodeWidth = 178;
    const nodeHeight = 62;
    const xSpacing = 240;
    const ySpacing = 106;
    const xPadding = 70;
    const yPadding = 56;
    const expandedSet = new Set(expandedNodeIds);

    const nodes: GraphVisualNode[] = [];
    const edges: GraphVisualEdge[] = [];
    const depthRows = new Map<number, number>();

    const nextRow = (depth: number): number => {
      const row = depthRows.get(depth) ?? 0;
      depthRows.set(depth, row + 1);
      return row;
    };

    const placeNode = (
      id: string,
      hash: string,
      kind: GraphVisualNode['kind'],
      label: string,
      depth: number
    ): GraphVisualNode => {
      const row = nextRow(depth);
      const node: GraphVisualNode = {
        id,
        hash,
        kind,
        label,
        depth,
        x: xPadding + depth * xSpacing,
        y: yPadding + row * ySpacing
      };
      nodes.push(node);
      return node;
    };

    const commitNode = placeNode(
      `commit:${commit.hash}`,
      commit.hash,
      'commit',
      `commit ${shortHash(commit.hash)}`,
      0
    );

    const rootTreeNode = placeNode(
      `tree:${commit.tree}:/`,
      commit.tree,
      'tree',
      `tree ${shortHash(commit.tree)}`,
      1
    );

    edges.push(
      makeEdge(
        `edge:${commitNode.id}->${rootTreeNode.id}`,
        commitNode,
        rootTreeNode,
        'tree',
        nodeWidth,
        nodeHeight
      )
    );

    const walkTree = (treeHash: string, parentNode: GraphVisualNode, depth: number, basePath: string): void => {
      if (!expandedSet.has(parentNode.id)) {
        return;
      }

      const treeObject = repoState.objects[treeHash];
      if (!treeObject || treeObject.type !== 'tree') {
        return;
      }

      for (const entry of treeObject.entries) {
        const path = basePath ? `${basePath}/${entry.name}` : entry.name;
        const childNode = placeNode(
          `${entry.kind}:${entry.hash}:${path}`,
          entry.hash,
          entry.kind,
          `${entry.kind} ${entry.name}`,
          depth
        );

        edges.push(
          makeEdge(
            `edge:${parentNode.id}->${childNode.id}`,
            parentNode,
            childNode,
            entry.name,
            nodeWidth,
            nodeHeight
          )
        );

        if (entry.kind === 'tree') {
          walkTree(entry.hash, childNode, depth + 1, path);
        }
      }
    };

    walkTree(commit.tree, rootTreeNode, 2, '');

    const width = Math.max(920, ...nodes.map((node) => node.x + nodeWidth + xPadding));
    const height = Math.max(440, ...nodes.map((node) => node.y + nodeHeight + yPadding));

    return {
      nodes,
      edges,
      width,
      height
    };
  }

  function makeEdge(
    id: string,
    fromNode: GraphVisualNode,
    toNode: GraphVisualNode,
    label: string,
    nodeWidth: number,
    nodeHeight: number
  ): GraphVisualEdge {
    const startX = fromNode.x + nodeWidth;
    const startY = fromNode.y + nodeHeight / 2;
    const endX = toNode.x;
    const endY = toNode.y + nodeHeight / 2;
    const curve = Math.max(50, Math.abs(endX - startX) * 0.42);
    const path = `M ${startX} ${startY} C ${startX + curve} ${startY}, ${endX - curve} ${endY}, ${endX} ${endY}`;

    return {
      id,
      fromId: fromNode.id,
      toId: toNode.id,
      label,
      path,
      labelX: (startX + endX) / 2,
      labelY: (startY + endY) / 2 - 10
    };
  }

  function graphNodeClass(node: GraphVisualNode): string {
    const selected = selectedGraphObjectHash === node.hash;
    return `visual-node ${node.kind}${selected ? ' selected' : ''}`;
  }

  async function runRepo(action: () => Promise<unknown> | unknown): Promise<void> {
    errorMessage = '';
    busy = true;

    try {
      await action();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Unexpected error';
    } finally {
      repoState = simulator.getState();
      busy = false;
    }
  }

  async function prepareLesson2(): Promise<void> {
    await runRepo(async () => {
      simulator.reset();
      await simulator.init();
      simulator.seedExampleProject();
      await simulator.status();
    });

    showObjectGraphScreen = false;
    selectedCommitHash = '';
    selectedGraphObjectHash = '';
    expandedTreeNodeIds = [];
  }

  function selectRepoFile(path: string): void {
    selectedRepoPath = path;
    repoEditorDraft = repoState.workingTree[path] ?? '';
  }

  function saveRepoFile(): void {
    if (!selectedRepoPath) {
      return;
    }

    simulator.setFile(selectedRepoPath, repoEditorDraft);
  }

  function addRepoFile(): void {
    const normalizedPath = newRepoFilePath.trim();
    if (!normalizedPath) {
      return;
    }

    simulator.setFile(normalizedPath, newRepoFileContent);
    selectedRepoPath = normalizedPath;
    repoEditorDraft = newRepoFileContent;
  }

  function removeTreeEntry(entryId: number): void {
    if (treeEntries.length <= 1) {
      return;
    }

    treeEntries = treeEntries.filter((entry) => entry.id !== entryId);
  }

  function addTreeEntry(): void {
    treeEntries = [
      ...treeEntries,
      {
        id: nextTreeEntryId,
        mode: '100644',
        kind: 'blob',
        name: `file-${nextTreeEntryId}.txt`,
        hash: '0000000000000000000000000000000000000000'
      }
    ];

    nextTreeEntryId += 1;
  }

  function updateTreeEntry(entryId: number, field: keyof Omit<DemoTreeEntry, 'id'>, value: string): void {
    treeEntries = treeEntries.map((entry) => {
      if (entry.id !== entryId) {
        return entry;
      }

      if (field === 'mode' && value !== '100644' && value !== '40000') {
        return entry;
      }

      if (field === 'kind' && value !== 'blob' && value !== 'tree') {
        return entry;
      }

      return {
        ...entry,
        [field]: value
      };
    });
  }

  function statusLines(status: GitStatus | null): string[] {
    if (!status) {
      return [];
    }

    return [
      `staged: ${status.staged.join(', ') || '-'}`,
      `staged + modified: ${status.stagedAndModified.join(', ') || '-'}`,
      `modified: ${status.modified.join(', ') || '-'}`,
      `untracked: ${status.untracked.join(', ') || '-'}`
    ];
  }
</script>

<svelte:head>
  <title>Git Visual Lab - Simplified Lessons</title>
  <meta
    name="description"
    content="Two focused lessons: Git object hashing and git init/status/commit with full .git/objects payload view."
  />
  <link
    rel="stylesheet"
    href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
  />
</svelte:head>

<main class="page">
  <header class="hero">
    <h1>Git Visual Lab</h1>
    <p>Two focused lessons: object hashing and basic repository flow.</p>
  </header>

  <section class="lesson-tabs">
    <button type="button" class:active={activeLesson === 'hashing'} on:click={() => (activeLesson = 'hashing')}>
      Lesson 1: Hashing Objects
    </button>
    <button type="button" class:active={activeLesson === 'repo'} on:click={() => (activeLesson = 'repo')}>
      Lesson 2: init, status, commit
    </button>
  </section>

  {#if errorMessage}
    <p class="error">{errorMessage}</p>
  {/if}

  {#if activeLesson === 'hashing'}
    <section class="lesson lesson-hashing">
      <header>
        <h2>Lesson 1: How hashing works for blob, tree, commit</h2>
        <p>
          This lesson shows the exact payload structure used for hashing: <code>{`<type> <size>\\0<body>`}</code>.
        </p>
      </header>

      <div class="hash-grid">
        <article class="card">
          <h3>Blob</h3>
          <label class="label" for="blob-body">Blob body</label>
          <textarea id="blob-body" rows="8" bind:value={blobBody}></textarea>

          <p><strong>SHA-1</strong> <code>{blobHash}</code></p>
          <p><strong>Payload sent to hash</strong></p>
          <pre>{escapeNulls(blobPayload)}</pre>
        </article>

        <article class="card">
          <h3>Tree</h3>
          <p class="hint">Each row builds one tree line: <code>{`<mode> <kind> <hash> <name>`}</code></p>

          <div class="tree-rows">
            {#each treeEntries as entry}
              <div class="tree-row">
                <input
                  type="text"
                  value={entry.mode}
                  aria-label="tree mode"
                  on:input={(event) => updateTreeEntry(entry.id, 'mode', (event.currentTarget as HTMLInputElement).value)}
                />
                <select
                  value={entry.kind}
                  aria-label="tree kind"
                  on:change={(event) => updateTreeEntry(entry.id, 'kind', (event.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="blob">blob</option>
                  <option value="tree">tree</option>
                </select>
                <input
                  type="text"
                  value={entry.hash}
                  aria-label="tree hash"
                  on:input={(event) => updateTreeEntry(entry.id, 'hash', (event.currentTarget as HTMLInputElement).value)}
                />
                <input
                  type="text"
                  value={entry.name}
                  aria-label="tree name"
                  on:input={(event) => updateTreeEntry(entry.id, 'name', (event.currentTarget as HTMLInputElement).value)}
                />
                <button type="button" on:click={() => removeTreeEntry(entry.id)}>Remove</button>
              </div>
            {/each}
          </div>

          <button type="button" class="secondary" on:click={addTreeEntry}>Add tree entry</button>

          <p><strong>SHA-1</strong> <code>{treeHash}</code></p>
          <p><strong>Payload sent to hash</strong></p>
          <pre>{escapeNulls(treePayload)}</pre>
        </article>

        <article class="card">
          <h3>Commit</h3>

          <div class="commit-fields">
            <label>
              <input type="checkbox" bind:checked={useComputedTreeHash} />
              Use computed tree hash from this lesson
            </label>

            {#if !useComputedTreeHash}
              <input type="text" bind:value={commitTreeHashInput} placeholder="tree hash" />
            {/if}

            <input type="text" bind:value={commitParentHash} placeholder="parent hash (optional)" />
            <input type="text" bind:value={commitAuthor} placeholder="author" />
            <input type="text" bind:value={commitTimestamp} placeholder="timestamp" />
            <input type="text" bind:value={commitMessage} placeholder="commit message" />
          </div>

          <p><strong>Effective tree hash</strong> <code>{useComputedTreeHash ? treeHash : normalizeHash(commitTreeHashInput)}</code></p>
          <p><strong>SHA-1</strong> <code>{commitHash}</code></p>
          <p><strong>Payload sent to hash</strong></p>
          <pre>{escapeNulls(commitPayload)}</pre>
        </article>
      </div>
    </section>
  {/if}

  {#if activeLesson === 'repo'}
    <section class="lesson lesson-repo">
      <header>
        <h2>Lesson 2: git init, status, commit with exact .git/objects payloads</h2>
        <p>
          Prepare the sample repository, then run commands and inspect decompressed object payloads exactly as
          <code>{`<type> <size>\\0<body>`}</code>.
        </p>
      </header>

      <section class="toolbar">
        <button type="button" on:click={prepareLesson2} disabled={busy}>Prepare example files</button>
        <button type="button" on:click={() => runRepo(() => simulator.status())} disabled={busy}>git status</button>
        <button type="button" on:click={() => runRepo(() => simulator.stageAll())} disabled={busy}>git add .</button>
        <button type="button" on:click={() => runRepo(() => simulator.commit(repoCommitMessage))} disabled={busy}>git commit</button>
        <input type="text" bind:value={repoCommitMessage} placeholder="commit message" />
      </section>

      <section class="repo-overview">
        <p><span>Branch</span> <code>{repoState.branch}</code></p>
        <p><span>HEAD</span> <code>{repoState.refs[repoState.headRef] ? shortHash(repoState.refs[repoState.headRef] as string) : 'null'}</code></p>
        <p><span>Working files</span> <strong>{workingPaths.length}</strong></p>
        <p><span>Index entries</span> <strong>{Object.keys(repoState.index).length}</strong></p>
        <p><span>Objects in store</span> <strong>{repoObjects.length}</strong></p>
      </section>

      <section class="graph-toolbar">
        <button type="button" class="secondary" on:click={openObjectGraphScreen}>
          Open visual commit/object graph screen
        </button>
        <p class="hint">
          This opens a separate full-screen graph view where you can click commit -> tree -> linked tree/blob.
        </p>
      </section>

      <section class="repo-grid">
        <article class="card working-card">
          <h3>Working tree (example files + edits)</h3>

          <div class="add-file-row">
            <input type="text" bind:value={newRepoFilePath} placeholder="src/extra.js" />
            <button type="button" on:click={() => runRepo(() => addRepoFile())} disabled={busy}>Add file</button>
          </div>

          <textarea rows="3" bind:value={newRepoFileContent}></textarea>

          <div class="editor-layout">
            <ul class="file-list">
              {#if workingPaths.length === 0}
                <li class="hint">No files yet. Click "Prepare example files".</li>
              {:else}
                {#each workingPaths as path}
                  <li>
                    <button type="button" class:selected={selectedRepoPath === path} on:click={() => selectRepoFile(path)}>
                      {path}
                    </button>
                  </li>
                {/each}
              {/if}
            </ul>

            <div>
              {#if selectedRepoPath}
                <p><code>{selectedRepoPath}</code></p>
                <textarea rows="12" bind:value={repoEditorDraft}></textarea>
                <button type="button" on:click={() => runRepo(() => saveRepoFile())} disabled={busy}>Save file</button>
              {:else}
                <p class="hint">Select a file to edit.</p>
              {/if}
            </div>
          </div>
        </article>

        <article class="card status-card">
          <h3>git status output groups</h3>
          {#if repoStatus}
            <ul class="status-summary">
              <li><span>staged</span><strong>{repoStatus.staged.length}</strong></li>
              <li><span>staged + modified</span><strong>{repoStatus.stagedAndModified.length}</strong></li>
              <li><span>modified</span><strong>{repoStatus.modified.length}</strong></li>
              <li><span>untracked</span><strong>{repoStatus.untracked.length}</strong></li>
            </ul>

            <div class="status-lines">
              {#each statusLines(repoStatus) as line}
                <p><code>{line}</code></p>
              {/each}
            </div>
          {:else}
            <p class="hint">Run git status.</p>
          {/if}
        </article>

        <article class="card objects-card">
          <h3>.git/objects (decompressed payload view)</h3>
          {#if repoObjects.length === 0}
            <p class="hint">No objects yet. Run git add / git commit.</p>
          {:else}
            <div class="objects-list">
              {#each repoObjects as object}
                <details>
                  <summary>
                    <span class="type {object.type}">{object.type}</span>
                    <code>{shortHash(object.hash)}</code>
                    <small>{objectStorePath(object.hash)}</small>
                  </summary>

                  <p><strong>Full hash</strong> <code>{object.hash}</code></p>
                  <p><strong>Payload in object file (before zlib compression)</strong></p>
                  <pre>{escapeNulls(payloadFromStoredObject(object))}</pre>
                </details>
              {/each}
            </div>
          {/if}
        </article>
      </section>
    </section>
  {/if}

  {#if showObjectGraphScreen}
    <section class="graph-screen" role="dialog" aria-modal="true">
      <div class="graph-screen-shell">
        <header class="graph-screen-header">
          <h2>Visual commit/object graph</h2>
          <div class="graph-screen-actions">
            {#if selectedCommit}
              <button type="button" class="secondary" on:click={expandAllTrees}>Expand all trees</button>
              <button type="button" class="secondary" on:click={collapseTrees}>Collapse trees</button>
            {/if}
            <button type="button" on:click={closeObjectGraphScreen}>Back to lesson</button>
          </div>
        </header>

        {#if repoCommits.length === 0}
          <p class="hint">No commits yet. Create at least one commit in Lesson 2.</p>
        {:else}
          <div class="graph-screen-layout">
            <aside class="graph-panel commit-panel">
              <h3>Commits</h3>
              <ul class="graph-commit-list">
                {#each repoCommits as commit}
                  <li>
                    <button
                      type="button"
                      class:selected={selectedCommitHash === commit.hash}
                      on:click={() => selectCommit(commit.hash)}
                    >
                      <span class="graph-kind commit">commit</span>
                      <code>{shortHash(commit.hash)}</code>
                      <span>{commit.message}</span>
                    </button>
                    <small>tree -> {shortHash(commit.tree)}</small>
                    <small>parents -> {commit.parents.length > 0 ? commit.parents.map((hash) => shortHash(hash)).join(', ') : '-'}</small>
                  </li>
                {/each}
              </ul>
            </aside>

            <div class="graph-panel canvas-panel">
              <h3>Graph</h3>
              {#if selectedCommit}
                <p class="hint">
                  Click a tree node to toggle children. Use "Expand all trees" to open all subfolders at once.
                </p>
                <div class="graph-canvas">
                  <svg viewBox={visualGraphViewBox} preserveAspectRatio="xMinYMin meet">
                    <defs>
                      <marker
                        id="graph-arrow"
                        markerWidth="9"
                        markerHeight="7"
                        refX="8"
                        refY="3.5"
                        orient="auto"
                      >
                        <polygon points="0 0, 9 3.5, 0 7" fill="rgba(156, 214, 242, 0.92)" />
                      </marker>
                    </defs>

                    <rect class="graph-bg" x="0" y="0" width={visualGraph.width} height={visualGraph.height}></rect>

                    {#each visualGraph.edges as edge (edge.id)}
                      <path class="visual-edge" d={edge.path} marker-end="url(#graph-arrow)"></path>
                      <text class="visual-edge-label" x={edge.labelX} y={edge.labelY}>{edge.label}</text>
                    {/each}

                    {#each visualGraph.nodes as node (node.id)}
                      <g
                        class={graphNodeClass(node)}
                        style={`transform: translate(${node.x}px, ${node.y}px)`}
                        on:click={() => onGraphNodeClick(node)}
                        on:keydown={(event) => onGraphNodeKeydown(event, node)}
                        role="button"
                        tabindex="0"
                      >
                        <rect width="178" height="62" rx="12" ry="12"></rect>
                        <text class="visual-node-title" x="10" y="24">{node.label}</text>
                        <text class="visual-node-hash" x="10" y="44">{shortHash(node.hash)}</text>
                        {#if node.kind === 'tree'}
                          <text
                            class="visual-node-action"
                            x="158"
                            y="44"
                            on:click={(event) => onTreeActionClick(event, node.id)}
                            on:keydown={(event) => onTreeActionKeydown(event, node.id)}
                            role="button"
                            tabindex="0"
                          >
                            {isTreeExpanded(node.id) ? '−' : '+'}
                          </text>
                        {/if}
                      </g>
                    {/each}
                  </svg>
                </div>
              {:else}
                <p class="hint">Select commit to render graph.</p>
              {/if}
            </div>

            <aside class="graph-panel inspector-panel">
              <h3>Selected object</h3>
              {#if selectedGraphObject}
                <p>
                  <span class={`graph-kind ${selectedGraphObject.type}`}>{selectedGraphObject.type}</span>
                  <code>{selectedGraphObject.hash}</code>
                </p>
                <p><strong>Object path</strong> <code>{objectStorePath(selectedGraphObject.hash)}</code></p>
                <p><strong>Payload</strong></p>
                <pre>{escapeNulls(payloadFromStoredObject(selectedGraphObject))}</pre>
              {:else}
                <p class="hint">Click commit/tree/blob node to inspect.</p>
              {/if}
            </aside>
          </div>
        {/if}
      </div>
    </section>
  {/if}
</main>
