import Anthropic from "@anthropic-ai/sdk";
import { executeTool, jsonSchemaOf, toolsFor, type AgentWorkspace } from "./agentTools";

export type { AgentWorkspace } from "./agentTools";

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type Tool = Anthropic.Beta.Messages.BetaTool;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export const DEFAULT_MODEL = "claude-opus-5-5";

export type AgentEvent =
  | { readonly type: "text"; readonly delta: string }
  | { readonly type: "tool"; readonly name: string; readonly path?: string; readonly ok: boolean; readonly summary?: string }
  | { readonly type: "notice"; readonly message: string };

const SYSTEM = `You are the assistant inside Unfold, an app for knowledge work on plain files.
The user's workspace is a folder of documents (mostly Markdown) kept in git.
Use the tools to look at files before you answer questions about them, and to make the edits the user asks for.
Your edits are not saved to the repository directly: they appear to the user as suggestions in the document, which they accept or reject and later publish.
When you call write_file, fill in its summary with one short line per change, written for the user.
When you edit a Markdown file, write the whole new file, keep its existing structure and tone, and use plain Markdown (headings, lists, tables, links).
After editing, say briefly which files you changed and why.
To answer what changed recently, use recent_changes, then compare_file or read_file for the documents that matter, and summarise by document in plain language (not commit by commit).
Open a proposal with propose_changes only when the user asks for their changes to be proposed or sent for review; the app asks them to confirm.`;

async function runTool(
  workspace: AgentWorkspace,
  readOnly: boolean,
  block: Anthropic.Beta.Messages.BetaToolUseBlock,
  emit: (event: AgentEvent) => void,
): Promise<ToolResult> {
  const outcome = await executeTool(workspace, readOnly, block.name, block.input);
  emit({ type: "tool", name: block.name, ok: outcome.ok, ...(outcome.path ? { path: outcome.path } : {}), ...(outcome.summary ? { summary: outcome.summary } : {}) });
  return { type: "tool_result", tool_use_id: block.id, content: outcome.content, ...(outcome.ok ? {} : { is_error: true }) };
}

/**
 * One user turn: streams Claude's reply, runs its tool calls against the workspace, and loops
 * until Claude is done. Returns the conversation including this turn.
 */
export async function runAgentTurn(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly history: ReadonlyArray<MessageParam>;
  readonly prompt: string;
  readonly context: string;
  readonly workspace: AgentWorkspace;
  readonly readOnly: boolean;
  readonly webSearch: boolean;
  readonly signal: AbortSignal;
  readonly emit: (event: AgentEvent) => void;
}): Promise<MessageParam[]> {
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [
    ...toolsFor(input.workspace, input.readOnly).map(
      (tool): Tool => ({
        name: tool.name,
        description: tool.description,
        input_schema: jsonSchemaOf(tool),
        // Large inputs (whole files) stream as they are generated; executeTool validates them.
        ...(tool.large ? { eager_input_streaming: true } : {}),
      }),
    ),
    ...(input.webSearch ? [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 5 }] : []),
  ];
  const system = input.readOnly
    ? `${SYSTEM}\nThis workspace is read-only for the user right now: you can read files and answer questions, but not edit.`
    : SYSTEM;
  const client = new Anthropic({ apiKey: input.apiKey, dangerouslyAllowBrowser: true });
  const messages: MessageParam[] = [
    ...input.history,
    {
      role: "user",
      content: input.context ? `${input.context}\n\n${input.prompt}` : input.prompt,
    },
  ];
  let retries = 0;
  for (let step = 0; step < 25; step++) {
    const stream = client.beta.messages.stream(
      {
        model: input.model,
        max_tokens: 64000,
        system,
        tools,
        messages,
        output_config: { effort: "medium" },
        // On a policy decline the API re-runs the turn on a fallback model instead of stopping.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal: input.signal },
    );
    stream.on("text", (delta) => input.emit({ type: "text", delta }));
    let message: Anthropic.Beta.Messages.BetaMessage;
    try {
      message = await stream.finalMessage();
      retries = 0;
    } catch (error) {
      // API errors (auth, rate limits) surface to the user; an unparseable tool input or a
      // dropped connection re-issues the turn a couple of times.
      if (error instanceof Anthropic.APIError || input.signal.aborted || retries++ >= 2) throw error;
      continue;
    }
    if (message.stop_reason === "refusal") {
      input.emit({ type: "notice", message: "The model declined this request." });
      messages.push({ role: "assistant", content: message.content });
      return messages;
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    for (const block of message.content) {
      if (block.type === "server_tool_use" && block.name === "web_search") {
        const query = (block.input as { query?: unknown }).query;
        input.emit({ type: "tool", name: "web_search", ok: true, ...(typeof query === "string" ? { path: query } : {}) });
      }
    }
    const toolUses = message.content.filter(
      (block): block is Anthropic.Beta.Messages.BetaToolUseBlock => block.type === "tool_use",
    );
    messages.push({ role: "assistant", content: message.content });
    if (toolUses.length === 0) return messages;
    if (message.stop_reason === "max_tokens") {
      input.emit({ type: "notice", message: "The reply was cut off before its edit finished." });
      return messages.slice(0, -1);
    }
    const results: ToolResult[] = [];
    for (const block of toolUses) results.push(await runTool(input.workspace, input.readOnly, block, input.emit));
    messages.push({ role: "user", content: results });
  }
  input.emit({ type: "notice", message: "Stopped after 25 steps." });
  return messages;
}
