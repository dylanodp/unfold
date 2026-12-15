import { z } from "zod";

import { normalizePath } from "./paths";

/** What the agent can do to the workspace; edits land as uncommitted changes. */
export interface AgentWorkspace {
  listFiles(): string[];
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  /** Commits in the last `days` days, as readable text. Absent where the source has no history. */
  recentChanges?(days: number): Promise<string>;
  /** A unified diff of `path` from version `ref` to now. */
  compareFile?(path: string, ref: string): Promise<string>;
  /**
   * Opens a proposal (pull request) with the uncommitted changes, after the user confirms in
   * the app. Resolves with what happened, for the agent to report.
   */
  proposeChanges?(title: string, description: string): Promise<string>;
}

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  /** JSON Schema for the input; every property listed is required. */
  readonly properties: Record<string, { type: "string" | "integer"; description?: string }>;
  /** Changes the workspace: left out when it is read-only. */
  readonly writes: boolean;
  /** Its input can be large (file contents), so it streams as generated. */
  readonly large?: boolean;
  readonly available: (workspace: AgentWorkspace) => boolean;
}

const always = () => true;

export const TOOL_SPECS: ReadonlyArray<ToolSpec> = [
  { name: "list_files", description: "List every file path in the workspace.", properties: {}, writes: false, available: always },
  {
    name: "read_file",
    description: "Read a text file from the workspace, including any uncommitted edits.",
    properties: { path: { type: "string", description: "Relative path, e.g. Notes/plan.md" } },
    writes: false,
    available: always,
  },
  {
    name: "write_file",
    description: "Create a file or replace its entire contents. The change is staged for the user to review.",
    properties: {
      path: { type: "string", description: "Relative path, e.g. Notes/plan.md" },
      summary: {
        type: "string",
        description:
          "What you changed, for the user: one short line per change, separated by newlines, at most 4 lines (e.g. 'Added a date to \"Finalise the 2027 roadmap\"').",
      },
      content: { type: "string", description: "The complete new file contents." },
    },
    writes: true,
    large: true,
    available: always,
  },
  {
    name: "delete_file",
    description: "Delete a file. The deletion is staged for the user to review.",
    properties: { path: { type: "string" } },
    writes: true,
    available: always,
  },
  {
    name: "recent_changes",
    description:
      "List the commits from the last few days: when, who, the message and the files each touched. Use it to answer what changed recently; read files or compare them for detail.",
    properties: { days: { type: "integer", description: "How many days back, 1 to 90." } },
    writes: false,
    available: (workspace) => workspace.recentChanges !== undefined,
  },
  {
    name: "compare_file",
    description: "Show how a file changed since a version (a commit ref from recent_changes), as a unified diff.",
    properties: { path: { type: "string" }, ref: { type: "string", description: "Commit ref of the older version." } },
    writes: false,
    available: (workspace) => workspace.compareFile !== undefined,
  },
  {
    name: "propose_changes",
    description:
      "Open a proposal (pull request) with all the uncommitted changes, for others to review. The user is asked to confirm first. Use it only when the user asks for their changes to be proposed or submitted for review, after making the edits.",
    properties: {
      title: { type: "string", description: "A short title saying what the changes do." },
      description: { type: "string", description: "What changed and why, in plain language for reviewers." },
    },
    writes: true,
    available: (workspace) => workspace.proposeChanges !== undefined,
  },
];

export const toolsFor = (workspace: AgentWorkspace, readOnly: boolean) =>
  TOOL_SPECS.filter((tool) => tool.available(workspace) && (!readOnly || !tool.writes));

export const jsonSchemaOf = (tool: ToolSpec) => ({
  type: "object" as const,
  properties: tool.properties,
  required: Object.keys(tool.properties),
  additionalProperties: false,
});

const Inputs = {
  list_files: z.object({}),
  read_file: z.object({ path: z.string() }),
  // The summary is for display only; an edit without one still goes through.
  write_file: z.object({ path: z.string(), content: z.string(), summary: z.string().optional() }),
  delete_file: z.object({ path: z.string() }),
  recent_changes: z.object({ days: z.number().int().min(1).max(90) }),
  compare_file: z.object({ path: z.string(), ref: z.string().min(1) }),
  propose_changes: z.object({ title: z.string().min(1).max(200), description: z.string() }),
};

export interface ToolOutcome {
  readonly ok: boolean;
  readonly content: string;
  readonly path?: string;
  /** write_file: the agent's own short description of the edit, shown on its change card. */
  readonly summary?: string;
}

/**
 * Runs one tool call. Inputs are untrusted model output (and may be cut short when streamed),
 * so each is validated against its schema and paths are confined to the workspace.
 */
export async function executeTool(workspace: AgentWorkspace, readOnly: boolean, name: string, input: unknown): Promise<ToolOutcome> {
  const spec = toolsFor(workspace, readOnly).find((tool) => tool.name === name);
  if (!spec) return { ok: false, content: `Tool ${name} is not available here.` };
  const schema = Inputs[name as keyof typeof Inputs];
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, content: `INVALID_JSON: the input did not match the tool's schema (${parsed.error.issues[0]?.message ?? "invalid"}).` };
  const data = parsed.data as Record<string, unknown>;
  let path: string | undefined;
  if (typeof data.path === "string") {
    path = normalizePath(data.path) ?? undefined;
    if (!path) return { ok: false, content: `Invalid path: ${data.path}` };
  }
  try {
    switch (name) {
      case "list_files":
        return { ok: true, content: workspace.listFiles().join("\n") || "(empty)" };
      case "read_file":
        return { ok: true, content: await workspace.readFile(path!), path: path! };
      case "write_file":
        await workspace.writeFile(path!, data.content as string);
        return {
          ok: true,
          content: `Staged changes to ${path}. The user sees them as suggestions to accept or reject.`,
          path: path!,
          ...(typeof data.summary === "string" && data.summary.trim() ? { summary: data.summary.trim().slice(0, 600) } : {}),
        };
      case "delete_file":
        await workspace.deleteFile(path!);
        return { ok: true, content: `Staged deletion of ${path}.`, path: path! };
      case "recent_changes":
        return { ok: true, content: await workspace.recentChanges!(data.days as number) };
      case "compare_file":
        return { ok: true, content: (await workspace.compareFile!(path!, data.ref as string)) || "No changes.", path: path! };
      case "propose_changes":
        return { ok: true, content: await workspace.proposeChanges!(data.title as string, data.description as string) };
      default:
        return { ok: false, content: `Unknown tool ${name}` };
    }
  } catch (error) {
    return { ok: false, content: error instanceof Error ? error.message : String(error), ...(path ? { path } : {}) };
  }
}
