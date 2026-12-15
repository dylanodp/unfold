import { describe, expect, it } from "vitest";

import { executeTool, toolsFor, type AgentWorkspace } from "./agentTools";

const workspace = (extra: Partial<AgentWorkspace> = {}): AgentWorkspace & { written: Record<string, string> } => {
  const written: Record<string, string> = {};
  return {
    written,
    listFiles: () => ["a.md"],
    readFile: async () => "text",
    writeFile: async (path, content) => void (written[path] = content),
    deleteFile: async () => undefined,
    ...extra,
  };
};

describe("agent tools", () => {
  it("offers only what the workspace supports, and no writes when read-only", () => {
    expect(toolsFor(workspace(), false).map((tool) => tool.name)).toEqual(["list_files", "read_file", "write_file", "delete_file"]);
    const full = workspace({ recentChanges: async () => "", compareFile: async () => "", proposeChanges: async () => "" });
    expect(toolsFor(full, true).map((tool) => tool.name)).toEqual(["list_files", "read_file", "recent_changes", "compare_file"]);
  });
  it("validates inputs, including ones cut short while streaming", async () => {
    const ws = workspace();
    expect((await executeTool(ws, false, "write_file", { path: "a.md" })).content).toMatch(/^INVALID_JSON/);
    expect((await executeTool(ws, false, "write_file", { path: "../etc/passwd", content: "x" })).ok).toBe(false);
    expect(await executeTool(ws, false, "write_file", { path: "notes/b.md", content: "hi" })).toMatchObject({ ok: true, path: "notes/b.md" });
    expect(await executeTool(ws, false, "write_file", { path: "notes/b.md", content: "hi", summary: " Added a greeting " })).toMatchObject({
      ok: true,
      path: "notes/b.md",
      summary: "Added a greeting",
    });
    expect(ws.written).toEqual({ "notes/b.md": "hi" });
  });
  it("refuses write tools in a read-only workspace", async () => {
    expect((await executeTool(workspace(), true, "write_file", { path: "a.md", content: "x" })).ok).toBe(false);
  });
  it("passes proposals through the workspace, which asks the user", async () => {
    const calls: string[] = [];
    const ws = workspace({ proposeChanges: async (title) => (calls.push(title), "The user chose not to open this proposal.") });
    expect((await executeTool(ws, false, "propose_changes", { title: "Fix typos", description: "" })).content).toContain("chose not to");
    expect(calls).toEqual(["Fix typos"]);
    expect((await executeTool(ws, false, "recent_changes", { days: 400 })).ok).toBe(false);
  });
});
