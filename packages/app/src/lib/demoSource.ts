import { unifiedPatch } from "./diff";
import { mimeTypeOf } from "./paths";
import type { CommitSummary, FileChange, FileVersion, Proposal, ProposalComment, ProposalsApi, TreeEntry, WorkspaceSource } from "./types";

const INITIAL_FILES: Record<string, string> = {
  "README.md": "# Demo workspace\n\nA sample workspace to try Unfold without connecting anything.\n\nOpen a document on the left, edit it, then ask the agent on the right to help.\n",
  "Business/Overview.md":
    "# Business Overview\n\nOur objectives, priorities and direction for the upcoming year.\n\n## Objectives\n\n- Establish product direction\n- Improve internal processes\n- Develop growth opportunities\n\n## Current priorities\n\n1. Finalise the [[Roadmap|2027 roadmap]]\n2. Document core operating procedures\n3. Interview ten prospective customers\n\n![Cover](../Assets/cover.svg)\n",
  "Business/Roadmap.md":
    "---\nstatus: Draft\nowner: Dylan\ntags: [planning, 2027]\nreviewed: false\n---\n\n# Roadmap\n\n| Quarter | Focus | Owner |\n| --- | --- | --- |\n| Q1 | Discovery interviews | Dylan |\n| Q2 | Private beta | Team |\n| Q3 | Public launch | Team |\n",
  "Business/Strategy/Positioning.md":
    "# Positioning\n\nEverything a user creates stays in standard files they own.\n",
  "Business/Operations/Processes.md":
    "# Processes\n\n- [x] Weekly planning on Mondays\n- [ ] Monthly review of objectives\n",
  "Business/Budget.csv":
    "Item,Quarter,Owner,Amount\nResearch interviews,Q1,Dylan,1200\nDesign contractor,Q1,Team,4800\nHosting,Q2,Team,240\nBeta incentives,Q2,Dylan,900\n\"Launch event, London\",Q3,Team,3500\n",
  "Business/Process.md":
    "# How a change is made\n\nEvery edit is a suggestion until someone approves it.\n\n```mermaid\nflowchart LR\n  A[Edit a document] --> B{Can you write?}\n  B -- Yes --> C[Commit to main]\n  B -- No --> D[Open a proposal]\n  D --> E[Review and discuss]\n  E --> C\n```\n\n## Publishing script\n\n```ts\n// Publish the documents folder as a site.\nexport async function publish(folder: string): Promise<number> {\n  const files = await list(folder, { recursive: true });\n  return files.filter((file) => file.endsWith(\".md\")).length;\n}\n```\n",
  "Research/Interviews.md": "# Customer interviews\n\n_No interviews recorded yet._\n",
  "Assets/cover.svg":
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="960" height="540" rx="32" fill="url(#g)"/><circle cx="780" cy="120" r="150" fill="#fff" opacity="0.12"/><text x="64" y="300" font-family="system-ui, sans-serif" font-size="72" font-weight="700" fill="#fff">Unfold</text><text x="68" y="360" font-family="system-ui, sans-serif" font-size="28" fill="#fff" opacity="0.85">Documents you own, with agents that help.</text></svg>\n',
  "Research/Landing.html":
    '<!doctype html><html><head><title>Launch page draft</title><style>body{font-family:system-ui,sans-serif;margin:0;color:#18181b}header{background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;padding:48px}h1{margin:0 0 8px;font-size:40px}main{padding:32px 48px;max-width:720px}img{width:100%;border-radius:16px}.cta{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#18181b;color:#fff;text-decoration:none}</style><script>document.title = "scripts never run here";</script></head><body><header><h1>Write with your team and your agents</h1><p>A draft of the launch page, kept as HTML in the workspace.</p></header><main><img src="../Assets/cover.svg" alt="Cover"><p>Everything you create stays in standard files you own. Version history comes from git; agents work on the same files.</p><a class="cta" href="https://example.com">Join the beta</a></main></body></html>\n',
  "Research/Report.pdf": makePdf([
    ["Quarterly research report", "Three interviews this quarter pointed at the same gap:", "teams want documents they own, with help from agents."],
    ["Findings", "1. Plain files matter more than features.", "2. Version history should be visible to everyone.", "3. Suggesting changes must not need git knowledge."],
  ]),
};

const EARLIER_VERSIONS: Record<string, ReadonlyArray<{ content: string; message: string; author: string; daysAgo: number }>> = {
  "Business/Overview.md": [
    {
      content: "# Business Overview\n\nWhat we want to do next year.\n\n## Objectives\n\n- Establish product direction\n- Hire a designer\n",
      message: "First outline of the overview",
      author: "Sam Rivera",
      daysAgo: 21,
    },
    {
      content:
        "# Business Overview\n\nOur objectives and direction for the upcoming year.\n\n## Objectives\n\n- Establish product direction\n- Improve internal processes\n\n## Current priorities\n\n1. Finalise the roadmap\n2. Interview prospective customers\n",
      message: "Add priorities",
      author: "You",
      daysAgo: 9,
    },
  ],
};

const POSITIONING_PROPOSED =
  "# Positioning\n\nEverything a team writes stays in plain files they own, on GitHub.\n\nUnfold is the friendly way in: read, edit and discuss documents without learning git.\n";

/** Sample suggested changes for the demo, held in memory like the rest of it. */
function createDemoProposals(workspace: {
  read: (path: string) => string;
  apply: (changes: ReadonlyArray<FileChange>, message: string, author: string) => void;
}): ProposalsApi & { create(changes: ReadonlyArray<FileChange>, title: string, body: string): number } {
  const now = Date.now();
  const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
  const base: Omit<Proposal, "number" | "title" | "body" | "author" | "state" | "createdAt" | "updatedAt" | "headRef" | "headSha"> = {
    draft: false,
    url: "#",
    baseRef: "main",
    comments: 0,
    mergeable: true,
  };
  const entries: { proposal: Proposal; changes: FileChange[]; comments: ProposalComment[] }[] = [
    {
      proposal: {
        ...base,
        number: 3,
        title: "Sharpen the positioning statement",
        body: "The current line undersells the GitHub part. This says who it's for and why it's different.",
        author: "sam-rivera",
        state: "open",
        createdAt: at(30),
        updatedAt: at(2),
        headRef: "unfold/sharpen-positioning",
        headSha: "demo-head-3",
      },
      changes: [{ path: "Business/Strategy/Positioning.md", content: POSITIONING_PROPOSED }],
      comments: [
        { id: "c1", kind: "comment", author: "alex-chen", body: "I like it. Should we name GitHub this early?", createdAt: at(20) },
        { id: "l1", kind: "line", author: "alex-chen", body: "\"friendly way in\" is good. Maybe \"the easy way in\"?", createdAt: at(19), path: "Business/Strategy/Positioning.md", line: 5, side: "RIGHT" },
        { id: "c2", kind: "comment", author: "sam-rivera", body: "Yes. Our first readers are on GitHub already.", createdAt: at(2) },
      ],
    },
    {
      proposal: {
        ...base,
        number: 2,
        title: "Add weekly planning checklist",
        body: "",
        author: "alex-chen",
        state: "merged",
        createdAt: at(200),
        updatedAt: at(180),
        headRef: "unfold/weekly-planning",
        headSha: "demo-head-2",
      },
      changes: [],
      comments: [],
    },
  ];
  const find = (number: number) => {
    const entry = entries.find((candidate) => candidate.proposal.number === number);
    if (!entry) throw new Error(`Proposal #${number} was not found.`);
    return entry;
  };
  const touch = (entry: (typeof entries)[number], patch: Partial<Proposal> = {}) => {
    entry.proposal = { ...entry.proposal, ...patch, updatedAt: new Date().toISOString(), comments: entry.comments.length };
  };
  for (const entry of entries) touch(entry, { updatedAt: entry.proposal.updatedAt });
  let id = 100;
  return {
    create(changes, title, body) {
      const number = Math.max(...entries.map((entry) => entry.proposal.number)) + 1;
      const created = new Date().toISOString();
      entries.unshift({
        proposal: { ...base, number, title, body, author: "you", state: "open", createdAt: created, updatedAt: created, headRef: `unfold/proposal-${number}`, headSha: `demo-head-${number}` },
        changes: [...changes],
        comments: [],
      });
      return number;
    },
    async list(state) {
      return entries
        .filter((entry) => (state === "open" ? entry.proposal.state === "open" : entry.proposal.state !== "open"))
        .map((entry) => entry.proposal);
    },
    async get(number) {
      return find(number).proposal;
    },
    async files(number) {
      return find(number).changes.map((change) => {
        const before = workspace.read(change.path);
        const after = change.content ?? "";
        const patch = unifiedPatch(before, after);
        const count = (sign: string) => patch.split("\n").filter((line) => line.startsWith(sign)).length;
        return { path: change.path, status: before ? (change.content === null ? "removed" : "modified") : "added", additions: count("+"), deletions: count("-"), patch } as const;
      });
    },
    async comments(number) {
      return find(number).comments;
    },
    async comment(number, body) {
      const entry = find(number);
      entry.comments.push({ id: `c${++id}`, kind: "comment", author: "you", body, createdAt: new Date().toISOString() });
      touch(entry);
    },
    async lineComment(number, input) {
      const entry = find(number);
      entry.comments.push({ id: `l${++id}`, kind: "line", author: "you", body: input.body, createdAt: new Date().toISOString(), path: input.path, line: input.line, side: input.side });
      touch(entry);
    },
    async review(number, event, body) {
      const entry = find(number);
      const reviewState = event === "APPROVE" ? "APPROVED" : event === "REQUEST_CHANGES" ? "CHANGES_REQUESTED" : "COMMENTED";
      entry.comments.push({ id: `r${++id}`, kind: "review", author: "you", body, createdAt: new Date().toISOString(), reviewState });
      touch(entry);
    },
    async merge(number) {
      const entry = find(number);
      if (entry.proposal.state !== "open") throw new Error("Only open proposals can be merged.");
      workspace.apply(entry.changes, `${entry.proposal.title} (#${number})`, entry.proposal.author);
      touch(entry, { state: "merged" });
    },
  };
}

/** A small uncompressed PDF, one text page per entry, so the demo can show the PDF viewer. */
function makePdf(pages: ReadonlyArray<ReadonlyArray<string>>): string {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) - 1 + 1;
  const pageIds: number[] = [];
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  for (const lines of pages) {
    const text = lines
      .map((line, index) => `BT /F1 ${index === 0 ? 24 : 14} Tf 72 ${720 - index * (index === 0 ? 0 : 28) - (index === 0 ? 0 : 24)} Td (${line.replace(/[()\\]/g, "")}) Tj ET`)
      .join("\n");
    const content = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

// Stands in for a git blob id, so uncommitted edits know which version they started from.
function shaOf(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return `demo-${(hash >>> 0).toString(16)}`;
}

/** An in-memory workspace: works without keys, and commits only into this browser tab. */
export function createDemoSource(): WorkspaceSource {
  const files = new Map(Object.entries(INITIAL_FILES));
  const binary = new Set<string>();
  const versions = new Map<string, { version: FileVersion; content: string | null }[]>();
  let counter = 0;
  // One ref per commit, shared by every file it touched, like git.
  const nextRef = () => `demo-${++counter}`;
  const record = (path: string, content: string | null, message: string, author = "You", date = new Date().toISOString(), ref = nextRef()) => {
    const list = versions.get(path) ?? [];
    list.unshift({ version: { ref, message, author, date }, content });
    versions.set(path, list);
  };
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  // Earlier drafts, so version history and comparing have something to show.
  for (const [path, drafts] of Object.entries(EARLIER_VERSIONS)) {
    for (const draft of drafts) record(path, draft.content, draft.message, draft.author, daysAgo(draft.daysAgo));
  }
  const initialRef = nextRef();
  for (const [path, content] of files) record(path, content, "Initial workspace", "You", daysAgo(1), initialRef);

  const proposals = createDemoProposals({
    read: (path) => files.get(path) ?? "",
    apply: (changes, message, author) => {
      const ref = nextRef();
      for (const change of changes) {
        if (change.content === null) files.delete(change.path);
        else files.set(change.path, change.content);
        record(change.path, change.content, message, author, undefined, ref);
      }
    },
  });

  return {
    kind: "demo",
    proposals,
    async propose(changes, title, body) {
      return { number: proposals.create(changes, title, body), url: "#" };
    },
    ref: () => "main",
    async access() {
      return "write";
    },
    async listTree() {
      const entries = new Map<string, TreeEntry>();
      for (const path of files.keys()) {
        const segments = path.split("/");
        for (let i = 1; i < segments.length; i++) {
          const dir = segments.slice(0, i).join("/");
          entries.set(dir, { path: dir, kind: "dir" });
        }
        entries.set(path, { path, kind: "file", sha: shaOf(files.get(path) ?? "") });
      }
      return [...entries.values()];
    },
    async readText(path) {
      const text = files.get(path);
      if (text === undefined) throw new Error(`${path} does not exist.`);
      return text;
    },
    async readBlobUrl(path) {
      const text = files.get(path) ?? "";
      // Uploaded binaries are kept base64-encoded in the demo.
      const bytes = binary.has(path) ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : text;
      return URL.createObjectURL(new Blob([bytes], { type: mimeTypeOf(path) }));
    },
    async commit(changes: ReadonlyArray<FileChange>, message: string) {
      const ref = nextRef();
      for (const change of changes) {
        if (change.content === null) files.delete(change.path);
        else files.set(change.path, change.content);
        if (change.encoding === "base64") binary.add(change.path);
        record(change.path, change.content, message, "You", undefined, ref);
      }
    },
    async recentCommits(since, limit) {
      // Versions are kept per file; a commit's files share its ref.
      const commits = new Map<string, CommitSummary & { files: string[] }>();
      for (const [path, list] of versions) {
        for (const { version } of list) {
          if (version.date < since) continue;
          const existing = commits.get(version.ref);
          if (existing) existing.files.push(path);
          else commits.set(version.ref, { ...version, files: [path] });
        }
      }
      return [...commits.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
    },
    async history(path) {
      return (versions.get(path) ?? []).map((entry) => entry.version);
    },
    async readTextAt(path, ref) {
      const entry = versions.get(path)?.find((candidate) => candidate.version.ref === ref);
      if (!entry || entry.content === null) throw new Error("That version has no contents.");
      return entry.content;
    },
  };
}
