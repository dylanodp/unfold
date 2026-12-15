import type Anthropic from "@anthropic-ai/sdk";
import { create } from "zustand";

import { DEFAULT_MODEL, runAgentTurn, type AgentEvent, type AgentWorkspace } from "./agent";
import { DEFAULT_OPENAI_MODEL, runOpenAITurn, type OpenAIMessage } from "./openaiAgent";
import { readStorage, writeStorage } from "./store";

export const ANTHROPIC_KEY = "unfold:anthropic-key:v1";
export const MODEL_KEY = "unfold:model:v1";
export const OPENAI_KEY = "unfold:openai-key:v1";
export const OPENAI_MODEL_KEY = "unfold:openai-model:v1";
export const PROVIDER_KEY = "unfold:provider:v1";
export const WEB_SEARCH_KEY = "unfold:web-search:v1";

export type Provider = "anthropic" | "openai";
export const currentProvider = (): Provider => readStorage<Provider>(PROVIDER_KEY, "anthropic");
/** The key for the chosen provider, or null with the reason it is missing. */
export function providerCredentials(provider: Provider) {
  const apiKey = readStorage<string>(provider === "openai" ? OPENAI_KEY : ANTHROPIC_KEY, "");
  const model =
    provider === "openai"
      ? readStorage<string>(OPENAI_MODEL_KEY, "") || DEFAULT_OPENAI_MODEL
      : readStorage<string>(MODEL_KEY, "") || DEFAULT_MODEL;
  return { apiKey, model };
}

export interface ChatItem {
  readonly role: "user" | "assistant";
  text: string;
  tools: { name: string; path?: string; ok: boolean; summary?: string }[];
  notices: string[];
}

export interface Conversation {
  readonly id: string;
  title: string;
  readonly createdAt: string;
  items: ChatItem[];
  /** Conversations stay with the provider they started on; their history formats differ. */
  provider?: Provider;
  history: Anthropic.Beta.Messages.BetaMessageParam[] | OpenAIMessage[];
}

const conversationsKey = (workspaceId: string) => `unfold:conversations:v1:${workspaceId}`;

interface AgentState {
  workspaceId: string | null;
  conversations: Conversation[];
  activeId: string | null;
  running: boolean;
  error: string | null;
  abort: AbortController | null;
  load(workspaceId: string): void;
  newConversation(): void;
  select(id: string): void;
  remove(id: string): void;
  send(prompt: string, context: string, workspace: AgentWorkspace, readOnly: boolean): Promise<void>;
  stop(): void;
  /** A proposal the agent wants to open, waiting for the user's yes or no. */
  confirmation: ProposalConfirmation | null;
  requestConfirmation(request: ProposalConfirmation): Promise<boolean>;
  resolveConfirmation(confirmed: boolean): void;
  /** A prompt sent from elsewhere in the app (page actions); the agent panel picks it up. */
  request: { readonly id: number; readonly prompt: string } | null;
  ask(prompt: string): void;
}

export interface ProposalConfirmation {
  readonly title: string;
  readonly description: string;
  readonly files: ReadonlyArray<string>;
}

export const useAgent = create<AgentState>()((set, get) => {
  let resolveConfirmation: ((confirmed: boolean) => void) | null = null;
  let requestCount = 0;
  const persist = () => {
    const { workspaceId, conversations } = get();
    if (workspaceId) writeStorage(conversationsKey(workspaceId), conversations.slice(0, 30));
  };
  const update = (id: string, change: (conversation: Conversation) => Conversation) => {
    set({
      conversations: get().conversations.map((conversation) =>
        conversation.id === id ? change(conversation) : conversation,
      ),
    });
  };

  return {
    workspaceId: null,
    conversations: [],
    activeId: null,
    running: false,
    error: null,
    abort: null,

    load(workspaceId) {
      get().abort?.abort();
      const conversations = readStorage<Conversation[]>(conversationsKey(workspaceId), []);
      set({
        workspaceId,
        conversations,
        activeId: conversations[0]?.id ?? null,
        running: false,
        error: null,
        abort: null,
      });
    },

    newConversation() {
      set({ activeId: null, error: null });
    },

    select(id) {
      set({ activeId: id, error: null });
    },

    remove(id) {
      set({
        conversations: get().conversations.filter((conversation) => conversation.id !== id),
        activeId: get().activeId === id ? null : get().activeId,
      });
      persist();
    },

    async send(prompt, context, workspace, readOnly) {
      let id = get().activeId;
      const existing = get().conversations.find((conversation) => conversation.id === id);
      const provider = existing?.provider ?? (existing ? "anthropic" : currentProvider());
      const { apiKey, model } = providerCredentials(provider);
      if (!apiKey) {
        set({ error: `Add your ${provider === "openai" ? "OpenAI" : "Anthropic"} API key in Settings to use the agent.` });
        return;
      }
      if (!id || !get().conversations.some((conversation) => conversation.id === id)) {
        id = crypto.randomUUID();
        const conversation: Conversation = {
          id,
          title: prompt.slice(0, 60),
          createdAt: new Date().toISOString(),
          items: [],
          provider,
          history: [],
        };
        set({ conversations: [conversation, ...get().conversations], activeId: id });
      }
      const conversationId = id;
      const abort = new AbortController();
      set({ running: true, error: null, abort });
      update(conversationId, (conversation) => ({
        ...conversation,
        items: [
          ...conversation.items,
          { role: "user", text: prompt, tools: [], notices: [] },
          { role: "assistant", text: "", tools: [], notices: [] },
        ],
      }));
      const onEvent = (event: AgentEvent) =>
        update(conversationId, (conversation) => {
          const items = [...conversation.items];
          const last = { ...items[items.length - 1]! };
          if (event.type === "text") last.text += event.delta;
          if (event.type === "tool") {
            last.tools = [
              ...last.tools,
              { name: event.name, ok: event.ok, ...(event.path ? { path: event.path } : {}), ...(event.summary ? { summary: event.summary } : {}) },
            ];
            // Text after a tool call starts a new paragraph.
            if (last.text && !last.text.endsWith("\n\n")) last.text += "\n\n";
          }
          if (event.type === "notice") last.notices = [...last.notices, event.message];
          items[items.length - 1] = last;
          return { ...conversation, items };
        });
      try {
        const history = get().conversations.find((conversation) => conversation.id === conversationId)!.history;
        const common = { apiKey, model, prompt, context, workspace, readOnly, signal: abort.signal, emit: onEvent };
        const next =
          provider === "openai"
            ? await runOpenAITurn({ ...common, history: history as OpenAIMessage[] })
            : await runAgentTurn({
                ...common,
                history: history as Anthropic.Beta.Messages.BetaMessageParam[],
                webSearch: readStorage<boolean>(WEB_SEARCH_KEY, false),
              });
        update(conversationId, (conversation) => ({ ...conversation, history: next }));
      } catch (error) {
        if (!abort.signal.aborted) set({ error: (error as Error).message });
      } finally {
        set({ running: false, abort: null });
        persist();
      }
    },

    stop() {
      get().abort?.abort();
      get().resolveConfirmation(false);
    },

    confirmation: null,
    requestConfirmation(request) {
      resolveConfirmation?.(false);
      set({ confirmation: request });
      return new Promise<boolean>((resolve) => {
        resolveConfirmation = resolve;
      });
    },
    resolveConfirmation(confirmed) {
      const resolve = resolveConfirmation;
      resolveConfirmation = null;
      set({ confirmation: null });
      resolve?.(confirmed);
    },

    request: null,
    ask(prompt) {
      set({ request: { id: ++requestCount, prompt } });
    },
  };
});
