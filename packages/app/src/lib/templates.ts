const today = () => new Date().toISOString().slice(0, 10);

/** Starting points offered in the "/" menu. Plain Markdown, so they work in any editor too. */
export const TEMPLATES: ReadonlyArray<{ id: string; label: string; hint: string; markdown: () => string }> = [
  {
    id: "meeting",
    label: "Meeting notes",
    hint: "Attendees, agenda, decisions, actions",
    markdown: () =>
      `## Meeting notes, ${today()}\n\n**Attendees:** Names\n\n### Agenda\n\n1. First topic\n\n### Decisions\n\n- What was decided\n\n### Actions\n\n- [ ] Who does what, by when\n`,
  },
  {
    id: "decision",
    label: "Decision record",
    hint: "Context, options, decision, consequences",
    markdown: () =>
      `## Decision: Title\n\n**Date:** ${today()}  \n**Status:** Proposed\n\n### Context\n\nWhat is the situation, and why does it need a decision?\n\n### Options\n\n1. First option\n2. Second option\n\n### Decision\n\nWhich option, and why.\n\n### Consequences\n\n- What changes as a result\n`,
  },
  {
    id: "brief",
    label: "Project brief",
    hint: "Goal, audience, scope, timeline",
    markdown: () =>
      `## Project brief\n\n### Goal\n\nOne sentence on what success looks like.\n\n### Audience\n\nWho this is for.\n\n### In scope\n\n- Included\n\n### Out of scope\n\n- Not included\n\n### Timeline\n\n| Milestone | Date |\n| --- | --- |\n| Kick-off | ${today()} |\n`,
  },
  {
    id: "weekly",
    label: "Weekly update",
    hint: "Done, next, blocked",
    markdown: () => `## Week of ${today()}\n\n### Done\n\n- Finished this week\n\n### Next\n\n- Planned for next week\n\n### Blocked\n\n- Waiting on\n`,
  },
];
