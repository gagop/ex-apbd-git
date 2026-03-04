export type GitObjectType = 'blob' | 'tree' | 'commit';

export interface TreeEntry {
  mode: '100644' | '40000';
  name: string;
  hash: string;
  kind: 'blob' | 'tree';
}

interface StoredGitObjectBase {
  hash: string;
  type: GitObjectType;
  raw: string;
  size: number;
  createdAt: number;
}

export interface BlobObject extends StoredGitObjectBase {
  type: 'blob';
  content: string;
}

export interface TreeObject extends StoredGitObjectBase {
  type: 'tree';
  entries: TreeEntry[];
}

export interface CommitObject extends StoredGitObjectBase {
  type: 'commit';
  tree: string;
  parents: string[];
  message: string;
  author: string;
  timestamp: string;
}

export type StoredGitObject = BlobObject | TreeObject | CommitObject;

export interface GitFlowNode {
  id: string;
  label: string;
  kind: 'working-file' | 'blob' | 'index' | 'tree' | 'commit' | 'ref' | 'head' | 'branch' | 'status' | 'merge';
  hash?: string;
}

export interface GitFlowEdge {
  from: string;
  to: string;
  labelPl: string;
  labelEn: string;
}

export interface GitFlowStep {
  id: string;
  pl: string;
  en: string;
  highlightNodeIds: string[];
}

export interface GitCommandFlow {
  command: string;
  summaryPl: string;
  summaryEn: string;
  nodes: GitFlowNode[];
  edges: GitFlowEdge[];
  steps: GitFlowStep[];
  createdAt: number;
}

export interface GitEvent {
  id: number;
  kind:
    | 'init'
    | 'reset'
    | 'object-created'
    | 'object-reused'
    | 'index-updated'
    | 'status'
    | 'commit'
    | 'ref-updated'
    | 'branch'
    | 'checkout'
    | 'merge';
  pl: string;
  en: string;
  at: number;
  meta?: Record<string, string>;
}

export interface GitStatus {
  untracked: string[];
  modified: string[];
  staged: string[];
  stagedAndModified: string[];
  clean: boolean;
}

export interface Narration {
  command: string;
  pl: string;
  en: string;
  detailsPl: string;
  detailsEn: string;
}

export interface BranchPointer {
  name: string;
  ref: string;
  hash: string | null;
  isCurrent: boolean;
}

export interface GitRepoState {
  initialized: boolean;
  branch: string;
  headRef: string;
  refs: Record<string, string | null>;
  workingTree: Record<string, string>;
  index: Record<string, string>;
  objects: Record<string, StoredGitObject>;
  events: GitEvent[];
  lastStatus: GitStatus | null;
  lastNarration: Narration;
  lastFlow: GitCommandFlow | null;
  commitHistory: string[];
  branches: BranchPointer[];
}

interface MutableTreeNode {
  files: Map<string, string>;
  dirs: Map<string, MutableTreeNode>;
}

interface InternalRepoState {
  initialized: boolean;
  branch: string;
  headRef: string;
  refs: Record<string, string | null>;
  workingTree: Record<string, string>;
  index: Record<string, string>;
  objects: Record<string, StoredGitObject>;
  events: GitEvent[];
  lastStatus: GitStatus | null;
  lastNarration: Narration;
  lastFlow: GitCommandFlow | null;
}

interface TreeBuildResult {
  rootTreeHash: string;
  treeHashesInOrder: string[];
}

const MAX_EVENTS = 120;

const defaultNarration: Narration = {
  command: 'ready',
  pl: 'Repozytorium nie zostało jeszcze zainicjalizowane.',
  en: 'The repository has not been initialized yet.',
  detailsPl: 'Uruchom `git init`, aby utworzyć strukturę .git w symulacji.',
  detailsEn: 'Run `git init` to create the .git structure in the simulation.'
};

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

function uniqueSorted(paths: Iterable<string>): string[] {
  return [...new Set(paths)].sort((a, b) => a.localeCompare(b));
}

function isBranchRef(ref: string): boolean {
  return ref.startsWith('refs/heads/');
}

export class GitSimulator {
  private state: InternalRepoState;
  private eventCounter: number;

  public constructor(branchName = 'main') {
    this.state = this.createInitialState(branchName);
    this.eventCounter = 1;
  }

  public getState(): GitRepoState {
    return {
      ...deepClone(this.state),
      commitHistory: this.getCommitHistory(),
      branches: this.getBranches()
    };
  }

  public reset(branchName = 'main'): void {
    this.state = this.createInitialState(branchName);
    this.eventCounter = 1;

    this.pushEvent('reset', 'Zresetowano symulację repozytorium.', 'Repository simulation has been reset.');
    this.setNarration({
      command: 'reset',
      pl: 'Wyczyszczono working tree, index i obiekty Git.',
      en: 'Cleared working tree, index, and Git objects.',
      detailsPl: 'To nowa, pusta symulacja. Uruchom `git init`, aby zacząć od początku.',
      detailsEn: 'This is a fresh simulation. Run `git init` to start from scratch.'
    });
    this.setFlow({
      command: 'reset',
      summaryPl: 'Symulacja została zresetowana.',
      summaryEn: 'Simulation has been reset.',
      nodes: [
        {
          id: 'reset',
          label: 'New empty repo',
          kind: 'status'
        }
      ],
      edges: [],
      steps: [
        {
          id: 'reset-step',
          pl: 'Wyczyszczono wszystkie struktury i obiekty.',
          en: 'All structures and objects have been cleared.',
          highlightNodeIds: ['reset']
        }
      ],
      createdAt: Date.now()
    });
  }

  public async init(): Promise<void> {
    if (this.state.initialized) {
      this.setNarration({
        command: 'git init',
        pl: 'Repozytorium już istnieje.',
        en: 'Repository already exists.',
        detailsPl: 'W Git `git init` na istniejącym repo tylko potwierdza stan.',
        detailsEn: 'In Git, running `git init` again only confirms repository state.'
      });
      this.setFlow({
        command: 'git init',
        summaryPl: 'Repozytorium było już gotowe.',
        summaryEn: 'Repository was already initialized.',
        nodes: [
          {
            id: 'head',
            label: `HEAD -> ${this.state.headRef}`,
            kind: 'head'
          }
        ],
        edges: [],
        steps: [
          {
            id: 'init-already',
            pl: 'Nie tworzono nowych struktur, bo repo już istnieje.',
            en: 'No new structures were created because the repo already exists.',
            highlightNodeIds: ['head']
          }
        ],
        createdAt: Date.now()
      });
      return;
    }

    this.state.initialized = true;
    this.state.refs[this.state.headRef] = null;
    this.pushEvent('init', 'Utworzono katalog .git i gałąź główną.', 'Created .git directory and default branch.');

    this.setNarration({
      command: 'git init',
      pl: 'Zainicjalizowano puste repozytorium Git.',
      en: 'Initialized an empty Git repository.',
      detailsPl:
        'Powstały struktury logiczne: HEAD -> refs/heads/main, puste refs i pusty magazyn obiektów.',
      detailsEn:
        'Logical structures were created: HEAD -> refs/heads/main, empty refs, and an empty object store.'
    });

    this.setFlow({
      command: 'git init',
      summaryPl: 'Powstały podstawowe struktury repozytorium.',
      summaryEn: 'Core repository structures were created.',
      nodes: [
        {
          id: 'head',
          label: 'HEAD',
          kind: 'head'
        },
        {
          id: 'branch-ref',
          label: this.state.headRef,
          kind: 'ref'
        },
        {
          id: 'objects',
          label: '.git/objects',
          kind: 'status'
        }
      ],
      edges: [
        {
          from: 'head',
          to: 'branch-ref',
          labelPl: 'wskazuje na',
          labelEn: 'points to'
        }
      ],
      steps: [
        {
          id: 'init-1',
          pl: 'Git tworzy katalog `.git` i plik HEAD.',
          en: 'Git creates the `.git` directory and HEAD file.',
          highlightNodeIds: ['head']
        },
        {
          id: 'init-2',
          pl: 'HEAD wskazuje na referencję gałęzi głównej.',
          en: 'HEAD points to the default branch reference.',
          highlightNodeIds: ['head', 'branch-ref']
        },
        {
          id: 'init-3',
          pl: 'Magazyn obiektów jest pusty i gotowy na bloby, tree oraz commit.',
          en: 'Object storage is empty and ready for blobs, trees, and commits.',
          highlightNodeIds: ['objects']
        }
      ],
      createdAt: Date.now()
    });
  }

  public seedExampleProject(): void {
    this.ensureInitialized();

    this.setFile('README.md', '# Git Visual Lab\n\nA sandbox for understanding Git internals.');
    this.setFile('src/app.js', 'export function hello(name) {\n  return `Hello ${name}`;\n}\n');
    this.setFile('src/styles.css', 'body {\n  font-family: sans-serif;\n  margin: 0;\n}\n');

    this.setNarration({
      command: 'seed project',
      pl: 'Dodano przykładowe pliki do working tree.',
      en: 'Added sample files to the working tree.',
      detailsPl: 'Pliki istnieją jeszcze tylko w katalogu roboczym i nie są zacommitowane.',
      detailsEn: 'Files currently exist only in the working tree and are not committed yet.'
    });

    this.setFlow({
      command: 'seed project',
      summaryPl: 'Dodano pliki demonstracyjne do working tree.',
      summaryEn: 'Inserted demo files into the working tree.',
      nodes: Object.keys(this.state.workingTree).map((path) => ({
        id: `file:${path}`,
        label: path,
        kind: 'working-file' as const
      })),
      edges: [],
      steps: [
        {
          id: 'seed-1',
          pl: 'Pliki pojawiły się tylko w katalogu roboczym.',
          en: 'Files appeared only in the working directory.',
          highlightNodeIds: Object.keys(this.state.workingTree).map((path) => `file:${path}`)
        }
      ],
      createdAt: Date.now()
    });
  }

  public setFile(path: string, content: string): void {
    this.ensureInitialized();
    const normalizedPath = this.normalizePath(path);

    this.state.workingTree[normalizedPath] = content;
    this.pushEvent('status', `Zmodyfikowano plik ${normalizedPath}.`, `Updated file ${normalizedPath}.`, {
      path: normalizedPath
    });

    this.setNarration({
      command: 'edit file',
      pl: `Zmieniono plik ${normalizedPath}.`,
      en: `Updated file ${normalizedPath}.`,
      detailsPl: 'Zmiana jest widoczna w working tree. Użyj git status, aby zobaczyć różnice.',
      detailsEn: 'The change is now in the working tree. Run git status to inspect differences.'
    });

    this.setFlow({
      command: 'edit file',
      summaryPl: 'Zmiana dotyczy tylko working tree.',
      summaryEn: 'The modification affects only the working tree.',
      nodes: [
        {
          id: `file:${normalizedPath}`,
          label: normalizedPath,
          kind: 'working-file'
        },
        {
          id: 'index',
          label: 'Index',
          kind: 'index'
        }
      ],
      edges: [
        {
          from: `file:${normalizedPath}`,
          to: 'index',
          labelPl: 'jeszcze nieprzeniesione',
          labelEn: 'not staged yet'
        }
      ],
      steps: [
        {
          id: 'edit-1',
          pl: 'Edytujesz zawartość pliku roboczego.',
          en: 'You edit a working file.',
          highlightNodeIds: [`file:${normalizedPath}`]
        },
        {
          id: 'edit-2',
          pl: 'Index nadal wskazuje poprzedni stan (lub brak pliku).',
          en: 'Index still points to previous snapshot (or no file).',
          highlightNodeIds: ['index']
        }
      ],
      createdAt: Date.now()
    });
  }

  public deleteFile(path: string): void {
    this.ensureInitialized();
    const normalizedPath = this.normalizePath(path);

    delete this.state.workingTree[normalizedPath];
    this.pushEvent('status', `Usunięto plik ${normalizedPath} z working tree.`, `Deleted ${normalizedPath} from working tree.`, {
      path: normalizedPath
    });

    this.setNarration({
      command: 'delete file',
      pl: `Usunięto plik ${normalizedPath} z working tree.`,
      en: `Deleted file ${normalizedPath} from the working tree.`,
      detailsPl: 'Aby utrwalić usunięcie, dodaj zmianę do index i wykonaj commit.',
      detailsEn: 'To persist deletion, stage the change and create a commit.'
    });

    this.setFlow({
      command: 'delete file',
      summaryPl: 'Plik zniknął z katalogu roboczego, ale nie z historii.',
      summaryEn: 'File was removed from working tree, not yet from history.',
      nodes: [
        {
          id: `file:${normalizedPath}`,
          label: normalizedPath,
          kind: 'working-file'
        },
        {
          id: 'index',
          label: 'Index',
          kind: 'index'
        },
        {
          id: 'head',
          label: 'HEAD snapshot',
          kind: 'head'
        }
      ],
      edges: [
        {
          from: 'head',
          to: 'index',
          labelPl: 'stary stan nadal obecny',
          labelEn: 'previous state still present'
        }
      ],
      steps: [
        {
          id: 'delete-1',
          pl: 'Usuwasz plik z working tree.',
          en: 'You remove a file from the working tree.',
          highlightNodeIds: [`file:${normalizedPath}`]
        },
        {
          id: 'delete-2',
          pl: 'Dopiero `git add .` zapisze usunięcie w index.',
          en: 'Only `git add .` records this deletion in index.',
          highlightNodeIds: ['index']
        }
      ],
      createdAt: Date.now()
    });
  }

  public async stageAll(): Promise<void> {
    this.ensureInitialized();

    const stagedPaths = uniqueSorted(this.collectAllPaths());

    if (stagedPaths.length === 0) {
      this.setNarration({
        command: 'git add .',
        pl: 'Brak plików do dodania do index.',
        en: 'No files to stage in index.',
        detailsPl: 'Working tree jest pusty.',
        detailsEn: 'Working tree is empty.'
      });
      this.setFlow({
        command: 'git add .',
        summaryPl: 'Brak zmian do stagingu.',
        summaryEn: 'No changes to stage.',
        nodes: [
          {
            id: 'index',
            label: 'Index',
            kind: 'index'
          }
        ],
        edges: [],
        steps: [
          {
            id: 'add-empty',
            pl: 'Nie znaleziono plików do dodania.',
            en: 'No files found for staging.',
            highlightNodeIds: ['index']
          }
        ],
        createdAt: Date.now()
      });
      return;
    }

    const flowNodes: GitFlowNode[] = [
      {
        id: 'index',
        label: 'Index',
        kind: 'index'
      }
    ];
    const flowEdges: GitFlowEdge[] = [];
    const flowSteps: GitFlowStep[] = [
      {
        id: 'add-1',
        pl: 'Git skanuje working tree i porównuje go z HEAD/index.',
        en: 'Git scans the working tree and compares it with HEAD/index.',
        highlightNodeIds: ['index']
      }
    ];

    for (const path of stagedPaths) {
      const fileNodeId = `file:${path}`;
      const blobNodeId = `blob:${path}`;
      flowNodes.push({
        id: fileNodeId,
        label: path,
        kind: 'working-file'
      });

      if (!(path in this.state.workingTree)) {
        delete this.state.index[path];
        this.pushEvent('index-updated', `Usunięto ${path} z index (delete staged).`, `Removed ${path} from index (delete staged).`, {
          path
        });

        flowEdges.push({
          from: fileNodeId,
          to: 'index',
          labelPl: 'oznacz usunięcie',
          labelEn: 'stage deletion'
        });
        continue;
      }

      const content = this.state.workingTree[path];
      const blob = await this.writeObject('blob', content, {
        content
      });
      this.state.index[path] = blob.hash;
      this.pushEvent('index-updated', `Dodano ${path} do index.`, `Staged ${path} in index.`, {
        path,
        blob: blob.hash
      });

      flowNodes.push({
        id: blobNodeId,
        label: `blob ${this.shortHash(blob.hash)}`,
        kind: 'blob',
        hash: blob.hash
      });
      flowEdges.push({
        from: fileNodeId,
        to: blobNodeId,
        labelPl: 'hashuj do blob',
        labelEn: 'hash into blob'
      });
      flowEdges.push({
        from: blobNodeId,
        to: 'index',
        labelPl: 'zapisz hash',
        labelEn: 'record hash'
      });
    }

    flowSteps.push({
      id: 'add-2',
      pl: 'Dla każdego pliku powstaje blob (lub używany jest istniejący).',
      en: 'Each file becomes a blob (or reuses an existing one).',
      highlightNodeIds: flowNodes.filter((node) => node.kind === 'blob').map((node) => node.id)
    });
    flowSteps.push({
      id: 'add-3',
      pl: 'Index przechowuje mapę path -> blob hash dla następnego commita.',
      en: 'Index stores path -> blob hash mapping for the next commit.',
      highlightNodeIds: ['index']
    });

    this.setNarration({
      command: 'git add .',
      pl: `Dodano ${stagedPaths.length} plik(ów) do index.`,
      en: `Staged ${stagedPaths.length} file(s) into index.`,
      detailsPl:
        'Dla każdego pliku Git tworzy (lub wykorzystuje) obiekt blob i zapisuje jego hash w index.',
      detailsEn:
        'For each file, Git creates (or reuses) a blob object and records its hash in the index.'
    });

    this.setFlow({
      command: 'git add .',
      summaryPl: 'Zmiany z working tree zostały przeniesione do index.',
      summaryEn: 'Changes moved from working tree into index.',
      nodes: uniqueByNodeId(flowNodes),
      edges: flowEdges,
      steps: flowSteps,
      createdAt: Date.now()
    });

    this.state.lastStatus = await this.computeStatus();
  }

  public async status(): Promise<GitStatus> {
    this.ensureInitialized();

    const status = await this.computeStatus();
    this.state.lastStatus = status;

    this.pushEvent(
      'status',
      `Status: staged ${status.staged.length}, modified ${status.modified.length}, untracked ${status.untracked.length}.`,
      `Status: staged ${status.staged.length}, modified ${status.modified.length}, untracked ${status.untracked.length}.`
    );

    this.setNarration({
      command: 'git status',
      pl: status.clean
        ? 'Brak zmian do zatwierdzenia. Working tree jest czyste.'
        : 'Wykryto zmiany w working tree i/lub index.',
      en: status.clean
        ? 'Nothing to commit, working tree clean.'
        : 'Detected changes in working tree and/or index.',
      detailsPl:
        'Porównano trzy migawki: HEAD (ostatni commit), index (staging area) i working tree (pliki robocze).',
      detailsEn:
        'Compared three snapshots: HEAD (last commit), index (staging area), and working tree (working files).'
    });

    this.setFlow({
      command: 'git status',
      summaryPl: 'Porównanie HEAD, index i working tree.',
      summaryEn: 'Comparison of HEAD, index, and working tree.',
      nodes: [
        {
          id: 'head',
          label: 'HEAD snapshot',
          kind: 'head'
        },
        {
          id: 'index',
          label: 'Index',
          kind: 'index'
        },
        {
          id: 'working',
          label: 'Working tree',
          kind: 'working-file'
        },
        {
          id: 'status',
          label: `staged ${status.staged.length} / modified ${status.modified.length} / untracked ${status.untracked.length}`,
          kind: 'status'
        }
      ],
      edges: [
        {
          from: 'head',
          to: 'status',
          labelPl: 'porównaj',
          labelEn: 'compare'
        },
        {
          from: 'index',
          to: 'status',
          labelPl: 'porównaj',
          labelEn: 'compare'
        },
        {
          from: 'working',
          to: 'status',
          labelPl: 'porównaj',
          labelEn: 'compare'
        }
      ],
      steps: [
        {
          id: 'status-1',
          pl: 'Git wylicza różnice między HEAD i index.',
          en: 'Git computes differences between HEAD and index.',
          highlightNodeIds: ['head', 'index']
        },
        {
          id: 'status-2',
          pl: 'Git wylicza różnice między index i working tree.',
          en: 'Git computes differences between index and working tree.',
          highlightNodeIds: ['index', 'working']
        },
        {
          id: 'status-3',
          pl: 'Wynik grupowany jest jako staged/modified/untracked.',
          en: 'The result is grouped into staged/modified/untracked.',
          highlightNodeIds: ['status']
        }
      ],
      createdAt: Date.now()
    });

    return status;
  }

  public async commit(message: string, author = 'student <student@example.com>'): Promise<string | null> {
    this.ensureInitialized();

    const cleanMessage = message.trim() || 'Update files';
    const headPaths = this.getHeadBlobHashes();
    const stagedPaths = this.getPathsWithStagedChanges(headPaths);

    if (stagedPaths.length === 0) {
      this.setNarration({
        command: 'git commit',
        pl: 'Brak zmian w index do zatwierdzenia.',
        en: 'No staged changes to commit.',
        detailsPl: 'Najpierw użyj git add ., aby zapisać migawkę plików do index.',
        detailsEn: 'Use git add . first to move file snapshots into the index.'
      });
      this.setFlow({
        command: 'git commit',
        summaryPl: 'Commit pominięty, bo index nie zawiera zmian.',
        summaryEn: 'Commit skipped because index has no changes.',
        nodes: [
          {
            id: 'index',
            label: 'Index',
            kind: 'index'
          }
        ],
        edges: [],
        steps: [
          {
            id: 'commit-empty',
            pl: 'Index nie różni się od HEAD, więc commit nie powstaje.',
            en: 'Index does not differ from HEAD, so no commit is created.',
            highlightNodeIds: ['index']
          }
        ],
        createdAt: Date.now()
      });
      return null;
    }

    const treeBuild = await this.buildTreeFromIndex();
    const parent = this.state.refs[this.state.headRef];
    const timestamp = new Date().toISOString();
    const parentLines = parent ? `parent ${parent}\n` : '';
    const commitRaw = `tree ${treeBuild.rootTreeHash}\n${parentLines}author ${author} ${timestamp}\ncommitter ${author} ${timestamp}\n\n${cleanMessage}`;
    const commitObject = await this.writeObject('commit', commitRaw, {
      tree: treeBuild.rootTreeHash,
      parents: parent ? [parent] : [],
      message: cleanMessage,
      author,
      timestamp
    });

    this.state.refs[this.state.headRef] = commitObject.hash;
    this.pushEvent(
      'ref-updated',
      `${this.state.headRef} -> ${this.shortHash(commitObject.hash)}`,
      `${this.state.headRef} -> ${this.shortHash(commitObject.hash)}`,
      {
        ref: this.state.headRef,
        hash: commitObject.hash
      }
    );
    this.pushEvent(
      'commit',
      `Utworzono commit ${this.shortHash(commitObject.hash)}.`,
      `Created commit ${this.shortHash(commitObject.hash)}.`,
      {
        hash: commitObject.hash,
        message: cleanMessage
      }
    );

    this.state.lastStatus = await this.computeStatus();
    this.setNarration({
      command: 'git commit',
      pl: `Zatwierdzono zmiany: ${cleanMessage}`,
      en: `Committed changes: ${cleanMessage}`,
      detailsPl:
        'Git utworzył obiekty tree i commit, po czym zaktualizował referencję gałęzi wskazywaną przez HEAD.',
      detailsEn:
        'Git created tree and commit objects, then updated the branch reference pointed by HEAD.'
    });

    const flowNodes: GitFlowNode[] = [
      {
        id: 'index',
        label: 'Index snapshot',
        kind: 'index'
      },
      {
        id: 'commit',
        label: `commit ${this.shortHash(commitObject.hash)}`,
        kind: 'commit',
        hash: commitObject.hash
      },
      {
        id: 'ref',
        label: this.state.headRef,
        kind: 'ref'
      },
      {
        id: 'head',
        label: 'HEAD',
        kind: 'head'
      }
    ];

    for (const treeHash of treeBuild.treeHashesInOrder) {
      flowNodes.push({
        id: `tree:${treeHash}`,
        label: `tree ${this.shortHash(treeHash)}`,
        kind: 'tree',
        hash: treeHash
      });
    }

    const flowEdges: GitFlowEdge[] = [];
    if (treeBuild.treeHashesInOrder.length > 0) {
      flowEdges.push({
        from: 'index',
        to: `tree:${treeBuild.rootTreeHash}`,
        labelPl: 'zbuduj tree',
        labelEn: 'build tree'
      });
      flowEdges.push({
        from: `tree:${treeBuild.rootTreeHash}`,
        to: 'commit',
        labelPl: 'ustaw tree commitu',
        labelEn: 'set commit tree'
      });
    }

    if (parent) {
      flowNodes.push({
        id: `parent:${parent}`,
        label: `parent ${this.shortHash(parent)}`,
        kind: 'commit',
        hash: parent
      });
      flowEdges.push({
        from: `parent:${parent}`,
        to: 'commit',
        labelPl: 'parent',
        labelEn: 'parent'
      });
    }

    flowEdges.push({
      from: 'commit',
      to: 'ref',
      labelPl: 'aktualizuj ref',
      labelEn: 'update ref'
    });
    flowEdges.push({
      from: 'head',
      to: 'ref',
      labelPl: 'wskazuje',
      labelEn: 'points to'
    });

    this.setFlow({
      command: 'git commit',
      summaryPl: 'Z index powstały obiekty tree i commit oraz aktualizacja gałęzi.',
      summaryEn: 'Index produced tree/commit objects and moved branch reference.',
      nodes: uniqueByNodeId(flowNodes),
      edges: flowEdges,
      steps: [
        {
          id: 'commit-1',
          pl: 'Git zamienia index na drzewo (`tree`) katalogów i plików.',
          en: 'Git turns index into a directory/file `tree` object.',
          highlightNodeIds: ['index', `tree:${treeBuild.rootTreeHash}`]
        },
        {
          id: 'commit-2',
          pl: 'Tworzony jest obiekt commit z referencją do tree i parenta.',
          en: 'A commit object is created with links to tree and parent.',
          highlightNodeIds: ['commit', parent ? `parent:${parent}` : 'commit']
        },
        {
          id: 'commit-3',
          pl: 'Ref gałęzi przesuwa się na nowy commit.',
          en: 'Branch ref moves to the new commit.',
          highlightNodeIds: ['commit', 'ref', 'head']
        }
      ],
      createdAt: Date.now()
    });

    return commitObject.hash;
  }

  public createBranch(name: string): void {
    this.ensureInitialized();

    const cleanName = this.normalizeBranchName(name);
    const ref = this.toBranchRef(cleanName);

    if (ref in this.state.refs) {
      throw new Error(`Branch ${cleanName} already exists.`);
    }

    const currentHead = this.state.refs[this.state.headRef] ?? null;
    this.state.refs[ref] = currentHead;

    this.pushEvent('branch', `Utworzono gałąź ${cleanName}.`, `Created branch ${cleanName}.`, {
      branch: cleanName,
      hash: currentHead ?? ''
    });

    this.setNarration({
      command: `git branch ${cleanName}`,
      pl: `Utworzono gałąź ${cleanName} wskazującą na bieżący commit.`,
      en: `Created branch ${cleanName} pointing at current commit.`,
      detailsPl: 'Nowa gałąź to po prostu dodatkowa referencja do commita.',
      detailsEn: 'A new branch is simply another reference pointing to a commit.'
    });

    this.setFlow({
      command: `git branch ${cleanName}`,
      summaryPl: 'Nowy ref gałęzi wskazuje ten sam commit co bieżąca gałąź.',
      summaryEn: 'New branch ref points to the same commit as current branch.',
      nodes: [
        {
          id: 'head',
          label: 'HEAD',
          kind: 'head'
        },
        {
          id: 'current-ref',
          label: this.state.headRef,
          kind: 'ref'
        },
        {
          id: 'new-ref',
          label: ref,
          kind: 'branch'
        }
      ],
      edges: [
        {
          from: 'head',
          to: 'current-ref',
          labelPl: 'wskazuje',
          labelEn: 'points to'
        },
        {
          from: 'new-ref',
          to: 'current-ref',
          labelPl: 'ten sam commit',
          labelEn: 'same commit'
        }
      ],
      steps: [
        {
          id: 'branch-1',
          pl: 'Git dopisuje nową referencję w `refs/heads`.',
          en: 'Git adds a new reference under `refs/heads`.',
          highlightNodeIds: ['new-ref']
        }
      ],
      createdAt: Date.now()
    });
  }

  public async checkout(name: string): Promise<void> {
    this.ensureInitialized();

    const cleanName = this.normalizeBranchName(name);
    const ref = this.toBranchRef(cleanName);

    if (!(ref in this.state.refs)) {
      throw new Error(`Branch ${cleanName} does not exist.`);
    }

    this.state.branch = cleanName;
    this.state.headRef = ref;

    const commitHash = this.state.refs[this.state.headRef];
    const snapshot = this.getSnapshotFromCommit(commitHash);
    this.state.workingTree = snapshot.workingTree;
    this.state.index = snapshot.index;
    this.state.lastStatus = await this.computeStatus();

    this.pushEvent('checkout', `Przełączono na gałąź ${cleanName}.`, `Switched to branch ${cleanName}.`, {
      branch: cleanName,
      hash: commitHash ?? ''
    });

    this.setNarration({
      command: `git checkout ${cleanName}`,
      pl: `HEAD wskazuje teraz na ${ref}.`,
      en: `HEAD now points to ${ref}.`,
      detailsPl: 'Working tree i index zostały ustawione zgodnie ze stanem tipa wybranej gałęzi.',
      detailsEn: 'Working tree and index were aligned to the selected branch tip.'
    });

    this.setFlow({
      command: `git checkout ${cleanName}`,
      summaryPl: 'HEAD i zawartość plików zostały przełączone na inną gałąź.',
      summaryEn: 'HEAD and file snapshots switched to a different branch.',
      nodes: [
        {
          id: 'head',
          label: 'HEAD',
          kind: 'head'
        },
        {
          id: 'ref',
          label: ref,
          kind: 'ref'
        },
        {
          id: 'working',
          label: 'Working tree',
          kind: 'working-file'
        },
        {
          id: 'index',
          label: 'Index',
          kind: 'index'
        }
      ],
      edges: [
        {
          from: 'head',
          to: 'ref',
          labelPl: 'wskazuje',
          labelEn: 'points to'
        },
        {
          from: 'ref',
          to: 'working',
          labelPl: 'odtwórz snapshot',
          labelEn: 'restore snapshot'
        },
        {
          from: 'ref',
          to: 'index',
          labelPl: 'ustaw index',
          labelEn: 'set index'
        }
      ],
      steps: [
        {
          id: 'checkout-1',
          pl: 'HEAD zaczyna wskazywać nową referencję gałęzi.',
          en: 'HEAD starts pointing at the new branch ref.',
          highlightNodeIds: ['head', 'ref']
        },
        {
          id: 'checkout-2',
          pl: 'Git odtwarza pliki i index ze snapshotu wskazanego commita.',
          en: 'Git restores files and index from the selected commit snapshot.',
          highlightNodeIds: ['working', 'index']
        }
      ],
      createdAt: Date.now()
    });
  }

  public async merge(sourceBranch: string, message?: string, author = 'student <student@example.com>'): Promise<string | null> {
    this.ensureInitialized();

    const cleanSource = this.normalizeBranchName(sourceBranch);
    const sourceRef = this.toBranchRef(cleanSource);
    const targetRef = this.state.headRef;

    if (!(sourceRef in this.state.refs)) {
      throw new Error(`Branch ${cleanSource} does not exist.`);
    }

    if (sourceRef === targetRef) {
      this.setNarration({
        command: `git merge ${cleanSource}`,
        pl: 'Nie można zmergować gałęzi z samą sobą.',
        en: 'Cannot merge a branch into itself.',
        detailsPl: 'Wybierz inną gałąź jako źródło merge.',
        detailsEn: 'Choose a different source branch for merge.'
      });
      return null;
    }

    const sourceHash = this.state.refs[sourceRef];
    const targetHash = this.state.refs[targetRef];

    if (!sourceHash) {
      this.setNarration({
        command: `git merge ${cleanSource}`,
        pl: `Gałąź ${cleanSource} nie ma commitów do połączenia.`,
        en: `Branch ${cleanSource} has no commits to merge.`,
        detailsPl: 'Merge pominięty, bo gałąź źródłowa jest pusta.',
        detailsEn: 'Merge skipped because the source branch is empty.'
      });
      return null;
    }

    if (targetHash === sourceHash) {
      this.setNarration({
        command: `git merge ${cleanSource}`,
        pl: 'Gałęzie wskazują ten sam commit. Brak zmian.',
        en: 'Branches point to the same commit. No changes.',
        detailsPl: 'Repo jest już zsynchronizowane między tymi gałęziami.',
        detailsEn: 'Repository is already synchronized between these branches.'
      });
      return null;
    }

    if (!targetHash || this.isAncestor(targetHash, sourceHash)) {
      this.state.refs[targetRef] = sourceHash;
      const snapshot = this.getSnapshotFromCommit(sourceHash);
      this.state.workingTree = snapshot.workingTree;
      this.state.index = snapshot.index;

      this.pushEvent('merge', `Fast-forward merge z ${cleanSource}.`, `Fast-forward merge from ${cleanSource}.`, {
        mode: 'fast-forward',
        source: cleanSource,
        hash: sourceHash
      });
      this.pushEvent(
        'ref-updated',
        `${targetRef} -> ${this.shortHash(sourceHash)}`,
        `${targetRef} -> ${this.shortHash(sourceHash)}`,
        {
          ref: targetRef,
          hash: sourceHash
        }
      );

      this.state.lastStatus = await this.computeStatus();
      this.setNarration({
        command: `git merge ${cleanSource}`,
        pl: 'Wykonano fast-forward merge bez nowego commita.',
        en: 'Fast-forward merge completed without creating a new commit.',
        detailsPl: 'Gałąź docelowa przesunęła się do commita gałęzi źródłowej.',
        detailsEn: 'Target branch pointer moved to the source branch commit.'
      });

      this.setFlow({
        command: `git merge ${cleanSource}`,
        summaryPl: 'Fast-forward: ref gałęzi przesunięty bez tworzenia merge commit.',
        summaryEn: 'Fast-forward: branch ref moved without creating a merge commit.',
        nodes: [
          {
            id: 'target-ref',
            label: targetRef,
            kind: 'ref'
          },
          {
            id: 'source-ref',
            label: sourceRef,
            kind: 'branch'
          },
          {
            id: 'source-commit',
            label: `commit ${this.shortHash(sourceHash)}`,
            kind: 'commit',
            hash: sourceHash
          }
        ],
        edges: [
          {
            from: 'source-ref',
            to: 'source-commit',
            labelPl: 'wskazuje',
            labelEn: 'points to'
          },
          {
            from: 'target-ref',
            to: 'source-commit',
            labelPl: 'przesuń ref',
            labelEn: 'move ref'
          }
        ],
        steps: [
          {
            id: 'merge-ff-1',
            pl: 'Git wykrywa, że historia docelowa jest przodkiem źródła.',
            en: 'Git detects target history is an ancestor of source.',
            highlightNodeIds: ['target-ref', 'source-ref']
          },
          {
            id: 'merge-ff-2',
            pl: 'Ref docelowej gałęzi przesuwa się bez tworzenia nowego commita.',
            en: 'Target branch ref moves forward with no new commit.',
            highlightNodeIds: ['target-ref', 'source-commit']
          }
        ],
        createdAt: Date.now()
      });

      return sourceHash;
    }

    if (targetHash && this.isAncestor(sourceHash, targetHash)) {
      this.setNarration({
        command: `git merge ${cleanSource}`,
        pl: 'Gałąź źródłowa jest już zawarta w bieżącej historii.',
        en: 'Source branch is already contained in current history.',
        detailsPl: 'Nie ma potrzeby tworzyć merge commita.',
        detailsEn: 'No merge commit is required.'
      });
      return null;
    }

    const targetSnapshot = this.getSnapshotFromCommit(targetHash).workingTree;
    const sourceSnapshot = this.getSnapshotFromCommit(sourceHash).workingTree;

    const mergedWorkingTree: Record<string, string> = {
      ...targetSnapshot
    };

    const conflicts: string[] = [];
    for (const path of Object.keys(sourceSnapshot)) {
      const targetContent = targetSnapshot[path];
      const sourceContent = sourceSnapshot[path];

      if (targetContent !== undefined && targetContent !== sourceContent) {
        conflicts.push(path);
        mergedWorkingTree[path] = [
          '<<<<<<< HEAD',
          targetContent,
          '=======',
          sourceContent,
          `>>>>>>> ${cleanSource}`
        ].join('\n');
      } else {
        mergedWorkingTree[path] = sourceContent;
      }
    }

    const mergedIndex = await this.createIndexFromWorkingTree(mergedWorkingTree);
    this.state.workingTree = mergedWorkingTree;
    this.state.index = mergedIndex;

    const treeBuild = await this.buildTreeFromIndex(mergedIndex);
    const timestamp = new Date().toISOString();
    const mergeMessage = message?.trim() || `Merge branch '${cleanSource}' into ${this.state.branch}`;
    const mergeRaw = `tree ${treeBuild.rootTreeHash}\nparent ${targetHash}\nparent ${sourceHash}\nauthor ${author} ${timestamp}\ncommitter ${author} ${timestamp}\n\n${mergeMessage}`;
    const mergeCommit = await this.writeObject('commit', mergeRaw, {
      tree: treeBuild.rootTreeHash,
      parents: [targetHash, sourceHash],
      message: mergeMessage,
      author,
      timestamp
    });

    this.state.refs[targetRef] = mergeCommit.hash;

    this.pushEvent('merge', `Utworzono merge commit ${this.shortHash(mergeCommit.hash)}.`, `Created merge commit ${this.shortHash(mergeCommit.hash)}.`, {
      mode: 'commit',
      source: cleanSource,
      hash: mergeCommit.hash,
      conflicts: String(conflicts.length)
    });

    this.pushEvent(
      'ref-updated',
      `${targetRef} -> ${this.shortHash(mergeCommit.hash)}`,
      `${targetRef} -> ${this.shortHash(mergeCommit.hash)}`,
      {
        ref: targetRef,
        hash: mergeCommit.hash
      }
    );

    this.state.lastStatus = await this.computeStatus();
    this.setNarration({
      command: `git merge ${cleanSource}`,
      pl:
        conflicts.length === 0
          ? `Utworzono merge commit bez konfliktów: ${this.shortHash(mergeCommit.hash)}.`
          : `Utworzono merge commit z ${conflicts.length} konfliktami oznaczonymi markerami.`,
      en:
        conflicts.length === 0
          ? `Created merge commit without conflicts: ${this.shortHash(mergeCommit.hash)}.`
          : `Created merge commit with ${conflicts.length} conflict marker(s).`,
      detailsPl:
        conflicts.length === 0
          ? 'Połączono historie z dwóch gałęzi i zapisano commit z dwoma parentami.'
          : 'Symulator używa markerów konfliktu `<<<<<<<`, `=======`, `>>>>>>>` i mimo to tworzy commit.',
      detailsEn:
        conflicts.length === 0
          ? 'Histories from two branches were combined and stored as a two-parent commit.'
          : 'Simulator writes conflict markers `<<<<<<<`, `=======`, `>>>>>>>` and still creates a commit.'
    });

    const flowNodes: GitFlowNode[] = [
      {
        id: 'target-parent',
        label: `target ${this.shortHash(targetHash)}`,
        kind: 'commit',
        hash: targetHash
      },
      {
        id: 'source-parent',
        label: `source ${this.shortHash(sourceHash)}`,
        kind: 'commit',
        hash: sourceHash
      },
      {
        id: `merge:${mergeCommit.hash}`,
        label: `merge ${this.shortHash(mergeCommit.hash)}`,
        kind: 'merge',
        hash: mergeCommit.hash
      },
      {
        id: 'target-ref',
        label: targetRef,
        kind: 'ref'
      }
    ];

    this.setFlow({
      command: `git merge ${cleanSource}`,
      summaryPl: 'Powstał merge commit z dwoma parentami.',
      summaryEn: 'A merge commit with two parents was created.',
      nodes: flowNodes,
      edges: [
        {
          from: 'target-parent',
          to: `merge:${mergeCommit.hash}`,
          labelPl: 'parent #1',
          labelEn: 'parent #1'
        },
        {
          from: 'source-parent',
          to: `merge:${mergeCommit.hash}`,
          labelPl: 'parent #2',
          labelEn: 'parent #2'
        },
        {
          from: `merge:${mergeCommit.hash}`,
          to: 'target-ref',
          labelPl: 'aktualizuj ref',
          labelEn: 'update ref'
        }
      ],
      steps: [
        {
          id: 'merge-1',
          pl: 'Git bierze dwa tipy gałęzi jako parenty nowego commita.',
          en: 'Git takes two branch tips as parents of the new commit.',
          highlightNodeIds: ['target-parent', 'source-parent']
        },
        {
          id: 'merge-2',
          pl: 'Powstaje merge commit wskazujący oba parenty.',
          en: 'A merge commit is created pointing to both parents.',
          highlightNodeIds: [`merge:${mergeCommit.hash}`]
        },
        {
          id: 'merge-3',
          pl: 'Ref bieżącej gałęzi przesuwa się na merge commit.',
          en: 'Current branch ref moves to the merge commit.',
          highlightNodeIds: [`merge:${mergeCommit.hash}`, 'target-ref']
        }
      ],
      createdAt: Date.now()
    });

    return mergeCommit.hash;
  }

  private createInitialState(branchName: string): InternalRepoState {
    const cleanBranchName = this.normalizeBranchName(branchName);
    const headRef = this.toBranchRef(cleanBranchName);

    return {
      initialized: false,
      branch: cleanBranchName,
      headRef,
      refs: {
        [headRef]: null
      },
      workingTree: {},
      index: {},
      objects: {},
      events: [],
      lastStatus: null,
      lastNarration: deepClone(defaultNarration),
      lastFlow: null
    };
  }

  private ensureInitialized(): void {
    if (this.state.initialized) {
      return;
    }

    throw new Error('Run git init first in this simulation.');
  }

  private normalizePath(path: string): string {
    const normalized = path.trim().replaceAll('\\', '/').replace(/^\/+/, '').replace(/\/+/g, '/');

    if (!normalized) {
      throw new Error('File path cannot be empty.');
    }

    if (normalized.startsWith('.git/')) {
      throw new Error('Paths inside .git are reserved in this simulator.');
    }

    return normalized;
  }

  private normalizeBranchName(name: string): string {
    const cleanName = name.trim();

    if (!cleanName) {
      throw new Error('Branch name cannot be empty.');
    }

    if (!/^[A-Za-z0-9._/-]+$/.test(cleanName)) {
      throw new Error('Branch name contains unsupported characters.');
    }

    if (cleanName.startsWith('/') || cleanName.endsWith('/')) {
      throw new Error('Branch name cannot start or end with /.');
    }

    return cleanName;
  }

  private toBranchRef(name: string): string {
    return `refs/heads/${name}`;
  }

  private setNarration(narration: Narration): void {
    this.state.lastNarration = narration;
  }

  private setFlow(flow: GitCommandFlow): void {
    this.state.lastFlow = flow;
  }

  private pushEvent(
    kind: GitEvent['kind'],
    pl: string,
    en: string,
    meta?: Record<string, string>
  ): void {
    const event: GitEvent = {
      id: this.eventCounter,
      kind,
      pl,
      en,
      at: Date.now(),
      meta
    };

    this.eventCounter += 1;
    this.state.events = [event, ...this.state.events].slice(0, MAX_EVENTS);
  }

  private async writeObject(
    type: GitObjectType,
    raw: string,
    data:
      | {
          content: string;
        }
      | {
          entries: TreeEntry[];
        }
      | {
          tree: string;
          parents: string[];
          message: string;
          author: string;
          timestamp: string;
        }
  ): Promise<StoredGitObject> {
    const hash = await this.hashObject(type, raw);
    const existing = this.state.objects[hash];

    if (existing) {
      this.pushEvent(
        'object-reused',
        `Ponowne użycie obiektu ${type} ${this.shortHash(hash)}.`,
        `Reused ${type} object ${this.shortHash(hash)}.`,
        {
          type,
          hash
        }
      );
      return existing;
    }

    const size = new TextEncoder().encode(raw).length;
    const createdAt = Date.now();
    let object: StoredGitObject;

    if (type === 'blob') {
      const blobData = data as {
        content: string;
      };

      object = {
        hash,
        type,
        raw,
        size,
        createdAt,
        content: blobData.content
      };
    } else if (type === 'tree') {
      const treeData = data as {
        entries: TreeEntry[];
      };

      object = {
        hash,
        type,
        raw,
        size,
        createdAt,
        entries: treeData.entries
      };
    } else {
      const commitData = data as {
        tree: string;
        parents: string[];
        message: string;
        author: string;
        timestamp: string;
      };

      object = {
        hash,
        type,
        raw,
        size,
        createdAt,
        tree: commitData.tree,
        parents: commitData.parents,
        message: commitData.message,
        author: commitData.author,
        timestamp: commitData.timestamp
      };
    }

    this.state.objects[hash] = object;
    this.pushEvent(
      'object-created',
      `Utworzono obiekt ${type}: ${this.shortHash(hash)}.`,
      `Created ${type} object: ${this.shortHash(hash)}.`,
      {
        type,
        hash
      }
    );

    return object;
  }

  private async hashObject(type: GitObjectType, raw: string): Promise<string> {
    const objectPayload = `${type} ${new TextEncoder().encode(raw).length}\u0000${raw}`;
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(objectPayload));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  private shortHash(hash: string): string {
    return hash.slice(0, 7);
  }

  private collectAllPaths(): string[] {
    const fromWorkingTree = Object.keys(this.state.workingTree);
    const fromIndex = Object.keys(this.state.index);
    const fromHead = Object.keys(this.getHeadBlobHashes());

    return uniqueSorted([...fromWorkingTree, ...fromIndex, ...fromHead]);
  }

  private getHeadBlobHashes(): Record<string, string> {
    const headCommitHash = this.state.refs[this.state.headRef];
    if (!headCommitHash) {
      return {};
    }

    const commitObject = this.state.objects[headCommitHash];
    if (!commitObject || commitObject.type !== 'commit') {
      return {};
    }

    return this.collectBlobHashesFromTree(commitObject.tree, '');
  }

  private collectBlobHashesFromTree(treeHash: string, prefix: string): Record<string, string> {
    const treeObject = this.state.objects[treeHash];
    if (!treeObject || treeObject.type !== 'tree') {
      return {};
    }

    const output: Record<string, string> = {};

    for (const entry of treeObject.entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'blob') {
        output[path] = entry.hash;
        continue;
      }

      const nested = this.collectBlobHashesFromTree(entry.hash, path);
      for (const [nestedPath, hash] of Object.entries(nested)) {
        output[nestedPath] = hash;
      }
    }

    return output;
  }

  private getSnapshotFromCommit(commitHash: string | null): {
    workingTree: Record<string, string>;
    index: Record<string, string>;
  } {
    if (!commitHash) {
      return {
        workingTree: {},
        index: {}
      };
    }

    const blobHashes = this.getBlobHashesFromCommit(commitHash);
    const workingTree: Record<string, string> = {};
    const index: Record<string, string> = {};

    for (const [path, blobHash] of Object.entries(blobHashes)) {
      const object = this.state.objects[blobHash];

      if (!object || object.type !== 'blob') {
        continue;
      }

      workingTree[path] = object.content;
      index[path] = blobHash;
    }

    return {
      workingTree,
      index
    };
  }

  private getBlobHashesFromCommit(commitHash: string): Record<string, string> {
    const commitObject = this.state.objects[commitHash];
    if (!commitObject || commitObject.type !== 'commit') {
      return {};
    }

    return this.collectBlobHashesFromTree(commitObject.tree, '');
  }

  private getPathsWithStagedChanges(headHashes: Record<string, string>): string[] {
    const allPaths = uniqueSorted([...Object.keys(headHashes), ...Object.keys(this.state.index)]);

    return allPaths.filter((path) => this.state.index[path] !== headHashes[path]);
  }

  private async buildTreeFromIndex(index = this.state.index): Promise<TreeBuildResult> {
    const root: MutableTreeNode = {
      files: new Map<string, string>(),
      dirs: new Map<string, MutableTreeNode>()
    };

    for (const [path, blobHash] of Object.entries(index)) {
      const segments = path.split('/').filter(Boolean);
      const fileName = segments.pop();

      if (!fileName) {
        continue;
      }

      let node = root;
      for (const segment of segments) {
        if (!node.dirs.has(segment)) {
          node.dirs.set(segment, {
            files: new Map<string, string>(),
            dirs: new Map<string, MutableTreeNode>()
          });
        }
        node = node.dirs.get(segment)!;
      }

      node.files.set(fileName, blobHash);
    }

    const treeHashesInOrder: string[] = [];

    const createTreeObject = async (node: MutableTreeNode): Promise<string> => {
      const entries: TreeEntry[] = [];

      for (const dirName of [...node.dirs.keys()].sort((a, b) => a.localeCompare(b))) {
        const childNode = node.dirs.get(dirName);
        if (!childNode) {
          continue;
        }

        const childHash = await createTreeObject(childNode);
        entries.push({
          mode: '40000',
          name: dirName,
          hash: childHash,
          kind: 'tree'
        });
      }

      for (const fileName of [...node.files.keys()].sort((a, b) => a.localeCompare(b))) {
        const blobHash = node.files.get(fileName);
        if (!blobHash) {
          continue;
        }

        entries.push({
          mode: '100644',
          name: fileName,
          hash: blobHash,
          kind: 'blob'
        });
      }

      const raw = entries
        .map((entry) => `${entry.mode} ${entry.kind} ${entry.hash} ${entry.name}`)
        .join('\n');
      const treeObject = await this.writeObject('tree', raw, {
        entries
      });

      treeHashesInOrder.push(treeObject.hash);
      return treeObject.hash;
    };

    return {
      rootTreeHash: await createTreeObject(root),
      treeHashesInOrder
    };
  }

  private async createIndexFromWorkingTree(workingTree: Record<string, string>): Promise<Record<string, string>> {
    const output: Record<string, string> = {};

    for (const path of uniqueSorted(Object.keys(workingTree))) {
      const content = workingTree[path];
      const blob = await this.writeObject('blob', content, {
        content
      });
      output[path] = blob.hash;
    }

    return output;
  }

  private async computeStatus(): Promise<GitStatus> {
    const headHashes = this.getHeadBlobHashes();
    const allPaths = this.collectAllPaths();

    const untracked: string[] = [];
    const modified: string[] = [];
    const staged: string[] = [];
    const stagedAndModified: string[] = [];

    for (const path of allPaths) {
      const hasWorkingFile = Object.prototype.hasOwnProperty.call(this.state.workingTree, path);
      const workingContent = this.state.workingTree[path];
      const indexHash = this.state.index[path];
      const headHash = headHashes[path];
      const workingHash = hasWorkingFile ? await this.hashObject('blob', workingContent) : null;
      const indexDiffersFromHead = indexHash !== headHash;

      if (!headHash && !indexHash && hasWorkingFile) {
        untracked.push(path);
        continue;
      }

      if (indexDiffersFromHead) {
        if (indexHash === undefined) {
          if (!hasWorkingFile) {
            staged.push(path);
          } else {
            stagedAndModified.push(path);
          }
        } else if (!hasWorkingFile || workingHash === indexHash) {
          staged.push(path);
        } else {
          stagedAndModified.push(path);
        }
        continue;
      }

      if (headHash) {
        if (!hasWorkingFile || workingHash !== headHash) {
          modified.push(path);
        }
      }
    }

    return {
      untracked,
      modified,
      staged,
      stagedAndModified,
      clean:
        untracked.length === 0 &&
        modified.length === 0 &&
        staged.length === 0 &&
        stagedAndModified.length === 0
    };
  }

  private getCommitHistory(): string[] {
    const history: string[] = [];
    let cursor = this.state.refs[this.state.headRef];

    while (cursor) {
      history.push(cursor);
      const object = this.state.objects[cursor];

      if (!object || object.type !== 'commit' || object.parents.length === 0) {
        break;
      }

      cursor = object.parents[0];
    }

    return history;
  }

  private getBranches(): BranchPointer[] {
    return Object.entries(this.state.refs)
      .filter(([ref]) => isBranchRef(ref))
      .map(([ref, hash]) => {
        const name = ref.replace('refs/heads/', '');
        return {
          name,
          ref,
          hash,
          isCurrent: ref === this.state.headRef
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private isAncestor(ancestorHash: string, descendantHash: string): boolean {
    if (ancestorHash === descendantHash) {
      return true;
    }

    const visited = new Set<string>();
    const stack: string[] = [descendantHash];

    while (stack.length > 0) {
      const cursor = stack.pop();
      if (!cursor || visited.has(cursor)) {
        continue;
      }

      visited.add(cursor);
      if (cursor === ancestorHash) {
        return true;
      }

      const object = this.state.objects[cursor];
      if (!object || object.type !== 'commit') {
        continue;
      }

      for (const parentHash of object.parents) {
        stack.push(parentHash);
      }
    }

    return false;
  }
}

function uniqueByNodeId(nodes: GitFlowNode[]): GitFlowNode[] {
  const seen = new Set<string>();
  const result: GitFlowNode[] = [];

  for (const node of nodes) {
    if (seen.has(node.id)) {
      continue;
    }

    seen.add(node.id);
    result.push(node);
  }

  return result;
}
