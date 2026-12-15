import { isMap, isScalar, isSeq, parseDocument } from "yaml";

const FRONT_MATTER = /^---\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** Splits a Markdown document into its YAML front matter (null when it has none) and body. */
export function splitFrontMatter(markdown: string): { frontMatter: string | null; body: string } {
  const match = FRONT_MATTER.exec(markdown);
  if (!match) return { frontMatter: null, body: markdown };
  return { frontMatter: match[1] ?? "", body: markdown.slice(match[0].length).replace(/^\r?\n/, "") };
}

export function joinFrontMatter(frontMatter: string | null, body: string): string {
  if (frontMatter === null) return body;
  const yaml = frontMatter.endsWith("\n") || frontMatter === "" ? frontMatter : `${frontMatter}\n`;
  return `---\n${yaml}---\n\n${body}`;
}

/** A property the panel can edit as text: a string, number, boolean, date or list of those. */
export type PropertyValue = string | string[];
export interface Property {
  readonly key: string;
  readonly value: PropertyValue;
  /** False for nested objects, which the panel shows but leaves to the source editor. */
  readonly editable: boolean;
}

export function readProperties(frontMatter: string): { properties: Property[]; error: string | null } {
  const doc = parseDocument(frontMatter);
  if (doc.errors.length > 0) return { properties: [], error: doc.errors[0]!.message.split("\n")[0]! };
  if (!isMap(doc.contents)) return { properties: [], error: doc.contents ? "The front matter is not a list of properties." : null };
  const properties = doc.contents.items.map((pair): Property => {
    const key = String(isScalar(pair.key) ? pair.key.value : pair.key);
    const node = pair.value;
    if (isSeq(node) && node.items.every(isScalar)) {
      return { key, value: node.items.map((item) => String(isScalar(item) ? item.value : "")), editable: true };
    }
    if (isScalar(node) || node === null) {
      const value = isScalar(node) ? node.value : "";
      return { key, value: value === null || value === undefined ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value), editable: true };
    }
    return { key, value: String(node), editable: false };
  });
  return { properties, error: null };
}

/** Typed like YAML would read it, so `draft: true` stays a boolean and `order: 2` a number. */
function typed(value: string): unknown {
  if (/^(true|false)$/.test(value)) return value === "true";
  if (/^-?\d+(\.\d+)?$/.test(value) && !/^0\d/.test(value)) return Number(value);
  return value;
}

/** Sets (or with value null, removes) one property, keeping the rest of the YAML and its comments. */
export function writeProperty(frontMatter: string, key: string, value: PropertyValue | null): string {
  const doc = parseDocument(frontMatter);
  if (value === null) doc.delete(key);
  else doc.set(key, Array.isArray(value) ? value.map(typed) : typed(value));
  const out = doc.contents === null || (isMap(doc.contents) && doc.contents.items.length === 0) ? "" : doc.toString();
  return out;
}

export function renameProperty(frontMatter: string, from: string, to: string): string {
  const doc = parseDocument(frontMatter);
  if (!isMap(doc.contents) || !to || doc.has(to)) return frontMatter;
  const pair = doc.contents.items.find((item) => isScalar(item.key) && item.key.value === from);
  if (!pair || !isScalar(pair.key)) return frontMatter;
  pair.key.value = to;
  return doc.toString();
}
