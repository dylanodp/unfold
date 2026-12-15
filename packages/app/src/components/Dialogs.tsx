import { useState } from "react";

import { DEFAULT_MODEL } from "../lib/agent";
import { ANTHROPIC_KEY, currentProvider, MODEL_KEY, OPENAI_KEY, OPENAI_MODEL_KEY, PROVIDER_KEY, WEB_SEARCH_KEY, type Provider } from "../lib/agentStore";
import { useAuth } from "../lib/auth";
import { DEFAULT_OPENAI_MODEL } from "../lib/openaiAgent";
import { navigate, repoUrl } from "../lib/router";
import { normalizePath } from "../lib/paths";
import { GITHUB_TOKEN_KEY, readStorage, useWorkspace, writeStorage } from "../lib/store";
import { Button, cn, Dialog, inputClass } from "./ui";

export function NameDialog(props: {
  readonly title: string;
  readonly initial: string;
  readonly confirm: string;
  readonly onSubmit: (path: string) => void;
  readonly onClose: () => void;
}) {
  const [value, setValue] = useState(props.initial);
  const path = normalizePath(value);
  return (
    <Dialog
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" disabled={!path} onClick={() => path && props.onSubmit(path)}>
            {props.confirm}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (path) props.onSubmit(path);
        }}
      >
        <input
          autoFocus
          className={inputClass}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onFocus={(event) => {
            const dot = event.target.value.lastIndexOf(".");
            const slash = event.target.value.lastIndexOf("/");
            event.target.setSelectionRange(slash + 1, dot > slash ? dot : event.target.value.length);
          }}
          aria-label="Path"
        />
        <p className="mt-2 text-xs text-muted-foreground">Use / to put it in a folder, e.g. Notes/Plan.md.</p>
      </form>
    </Dialog>
  );
}

/** Parses "owner/repo", "owner/repo@branch" or a github.com URL. */
export function parseRepo(input: string): { owner: string; repo: string; branch?: string } | null {
  const trimmed = input.trim().replace(/\.git$/, "");
  const url = trimmed.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)(?:\/tree\/([^\s#?]+))?/);
  if (url) return { owner: url[1]!, repo: url[2]!, ...(url[3] ? { branch: url[3] } : {}) };
  const short = trimmed.match(/^([\w.-]+)\/([\w.-]+)(?:@([\w./-]+))?$/);
  if (short) return { owner: short[1]!, repo: short[2]!, ...(short[3] ? { branch: short[3] } : {}) };
  return null;
}

export function SettingsDialog(props: { readonly onClose: () => void }) {
  const [provider, setProvider] = useState<Provider>(() => currentProvider());
  const [anthropicKey, setAnthropicKey] = useState(() => readStorage<string>(ANTHROPIC_KEY, ""));
  const [model, setModel] = useState(() => readStorage<string>(MODEL_KEY, ""));
  const [openaiKey, setOpenaiKey] = useState(() => readStorage<string>(OPENAI_KEY, ""));
  const [openaiModel, setOpenaiModel] = useState(() => readStorage<string>(OPENAI_MODEL_KEY, ""));
  const [webSearch, setWebSearch] = useState(() => readStorage<boolean>(WEB_SEARCH_KEY, false));
  const [githubToken, setGithubToken] = useState(() => readStorage<string>(GITHUB_TOKEN_KEY, ""));
  const user = useAuth((state) => state.user);
  const save = () => {
    writeStorage(PROVIDER_KEY, provider);
    writeStorage(ANTHROPIC_KEY, anthropicKey.trim() || undefined);
    writeStorage(MODEL_KEY, model.trim() || undefined);
    writeStorage(OPENAI_KEY, openaiKey.trim() || undefined);
    writeStorage(OPENAI_MODEL_KEY, openaiModel.trim() || undefined);
    writeStorage(WEB_SEARCH_KEY, webSearch);
    const tokenChanged = githubToken.trim() !== readStorage<string>(GITHUB_TOKEN_KEY, "");
    writeStorage(GITHUB_TOKEN_KEY, githubToken.trim() || undefined);
    props.onClose();
    // A new GitHub credential changes what every workspace can do; start fresh with it.
    if (tokenChanged) window.location.reload();
  };
  const section = "flex flex-col gap-3 rounded-xl border border-border bg-card p-4";
  return (
    <Dialog
      title="Settings"
      description="Keys are stored only in this browser and sent only to the service they belong to."
      onClose={props.onClose}
      wide
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <section className={section}>
          <h3 className="font-medium">Agent</h3>
          <div className="flex gap-2" role="radiogroup" aria-label="Provider">
            {(["anthropic", "openai"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={provider === option}
                className={cn(
                  "flex-1 cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors",
                  provider === option ? "border-primary bg-primary/5" : "border-border hover:bg-accent",
                )}
                onClick={() => setProvider(option)}
              >
                <span className="block font-medium">{option === "anthropic" ? "Claude" : "OpenAI"}</span>
                <span className="block text-xs text-muted-foreground">{option === "anthropic" ? "Anthropic API key" : "OpenAI API key"}</span>
              </button>
            ))}
          </div>
          {provider === "anthropic" ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">Anthropic API key</span>
                <input className={inputClass} type="password" autoComplete="off" placeholder="sk-ant-…" value={anthropicKey} onChange={(event) => setAnthropicKey(event.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">Model</span>
                <input className={inputClass} placeholder={DEFAULT_MODEL} value={model} onChange={(event) => setModel(event.target.value)} />
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                <input type="checkbox" checked={webSearch} onChange={(event) => setWebSearch(event.target.checked)} />
                Let the agent search the web (billed per search; your organisation must allow web search)
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">OpenAI API key</span>
                <input className={inputClass} type="password" autoComplete="off" placeholder="sk-…" value={openaiKey} onChange={(event) => setOpenaiKey(event.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">Model</span>
                <input className={inputClass} placeholder={DEFAULT_OPENAI_MODEL} value={openaiModel} onChange={(event) => setOpenaiModel(event.target.value)} />
              </label>
            </>
          )}
        </section>
        <section className={section}>
          <h3 className="font-medium">GitHub</h3>
          {user ? (
            <p className="text-[13px] text-muted-foreground">Signed in as {user.login}.</p>
          ) : null}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Personal access token (instead of signing in)</span>
            <input className={inputClass} type="password" autoComplete="off" placeholder="github_pat_…" value={githubToken} onChange={(event) => setGithubToken(event.target.value)} />
            <span className="text-xs text-muted-foreground">
              A fine-grained token with <b>Contents: Read and write</b> (and <b>Pull requests</b> to propose changes).
            </span>
          </label>
        </section>
      </div>
    </Dialog>
  );
}

export function AddWorkspaceDialog(props: { readonly onClose: () => void; readonly onNeedToken: () => void }) {
  const addGitHubWorkspace = useWorkspace((state) => state.addGitHubWorkspace);
  const [value, setValue] = useState("");
  const [branch, setBranch] = useState("");
  const parsed = parseRepo(value);
  const hasToken = readStorage<string>(GITHUB_TOKEN_KEY, "") !== "";
  const add = () => {
    if (!parsed) return;
    const github = { owner: parsed.owner, repo: parsed.repo, branch: parsed.branch ?? branch.trim() };
    // Saved workspaces open for editing; without sign-in a public repository opens for reading.
    if (hasToken) void addGitHubWorkspace(github);
    navigate(repoUrl({ ...github, ref: github.branch || null }));
    props.onClose();
  };
  return (
    <Dialog
      title="Open a GitHub repository"
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" disabled={!parsed} onClick={add}>
            Open
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {!hasToken ? (
          <p className="rounded-lg bg-accent px-3 py-2 text-xs">
            Public repositories open for reading. To edit or open private ones, sign in with GitHub or{" "}
            <button type="button" className="cursor-pointer text-primary underline" onClick={props.onNeedToken}>
              add a token
            </button>
            .
          </p>
        ) : null}
        <label className="flex flex-col gap-1">
          <span className="font-medium">Repository</span>
          <input autoFocus className={inputClass} placeholder="owner/repo or https://github.com/owner/repo" value={value} onChange={(event) => setValue(event.target.value)} />
        </label>
        {parsed && !parsed.branch ? (
          <label className="flex flex-col gap-1">
            <span className="font-medium">Branch</span>
            <input className={inputClass} placeholder="Default branch" value={branch} onChange={(event) => setBranch(event.target.value)} />
          </label>
        ) : null}
      </div>
    </Dialog>
  );
}
