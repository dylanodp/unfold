import type { AgentEvent } from "./agent";
import { executeTool, jsonSchemaOf, toolsFor, type AgentWorkspace } from "./agentTools";

/** Chat Completions message shapes, kept to what Unfold sends and reads. */
export type OpenAIMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

export const DEFAULT_OPENAI_MODEL = "gpt-5";

const SYSTEM = `You are the assistant inside Unfold, an app for knowledge work on plain files.
The user's workspace is a folder of documents (mostly Markdown) kept in git.
Use the tools to look at files before you answer questions about them, and to make the edits the user asks for.
Your edits appear to the user as uncommitted changes to review and commit.
When you edit a Markdown file, write the whole new file and keep its structure and tone.
After editing, say briefly which files you changed and why.
To answer what changed recently, use recent_changes, then compare_file or read_file, and summarise by document.
Use propose_changes only when the user asks for their changes to be proposed for review; the app asks them to confirm.`;

/** One user turn against OpenAI's Chat Completions API, with the same tools as the Claude agent. */
export async function runOpenAITurn(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly history: ReadonlyArray<OpenAIMessage>;
  readonly prompt: string;
  readonly context: string;
  readonly workspace: AgentWorkspace;
  readonly readOnly: boolean;
  readonly signal: AbortSignal;
  readonly emit: (event: AgentEvent) => void;
}): Promise<OpenAIMessage[]> {
  const tools = toolsFor(input.workspace, input.readOnly).map((tool) => ({
    type: "function" as const,
    function: { name: tool.name, description: tool.description, parameters: jsonSchemaOf(tool) },
  }));
  const messages: OpenAIMessage[] = [
    ...(input.history.length === 0 ? [{ role: "system" as const, content: SYSTEM }] : []),
    ...input.history,
    { role: "user", content: input.context ? `${input.context}\n\n${input.prompt}` : input.prompt },
  ];
  for (let step = 0; step < 25; step++) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: input.signal,
      headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: input.model, messages, tools }),
    });
    if (!response.ok) {
      const detail = await response
        .json()
        .then((body: { error?: { message?: string } }) => body.error?.message)
        .catch(() => undefined);
      throw new Error(`OpenAI ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    const body = (await response.json()) as {
      choices: { message: Extract<OpenAIMessage, { role: "assistant" }>; finish_reason: string }[];
    };
    const message = body.choices[0]?.message;
    if (!message) throw new Error("OpenAI returned no reply.");
    messages.push({ role: "assistant", content: message.content, ...(message.tool_calls ? { tool_calls: message.tool_calls } : {}) });
    if (message.content) input.emit({ type: "text", delta: message.content });
    if (!message.tool_calls?.length) return messages;
    for (const call of message.tool_calls) {
      let args: unknown;
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = undefined;
      }
      const outcome = await executeTool(input.workspace, input.readOnly, call.function.name, args);
      input.emit({ type: "tool", name: call.function.name, ok: outcome.ok, ...(outcome.path ? { path: outcome.path } : {}), ...(outcome.summary ? { summary: outcome.summary } : {}) });
      messages.push({ role: "tool", tool_call_id: call.id, content: outcome.ok ? outcome.content : `Error: ${outcome.content}` });
    }
  }
  input.emit({ type: "notice", message: "Stopped after 25 steps." });
  return messages;
}
