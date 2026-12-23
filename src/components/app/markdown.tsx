import { Fragment, type ReactNode } from "react";

/** Bold, italics, lists and paragraphs. Builds React nodes, so model output can never inject HTML. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(<Tag key={blocks.length}>{list.items.map((i, n) => <li key={n}><Inline text={i} /></li>)}</Tag>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const item = /^(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      const ordered = !!item[2];
      if (list && (list as { ordered: boolean }).ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push(item[3]!);
    } else {
      flush();
      if (line) blocks.push(<p key={blocks.length}><Inline text={line.replace(/^#{1,4}\s+/, "")} /></p>);
    }
  }
  flush();
  return <>{blocks}</>;
}

function Inline({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g).map((s, i) => s.startsWith("**") && s.length > 4 ? <strong key={i} className="font-semibold">{s.slice(2, -2)}</strong> : s.length > 2 && s.startsWith("*") && s.endsWith("*") ? <em key={i}>{s.slice(1, -1)}</em> : s.length > 2 && s.startsWith("`") ? <code key={i} className="rounded bg-sunken px-1 font-mono text-[0.9em]">{s.slice(1, -1)}</code> : <Fragment key={i}>{s}</Fragment>)}</>;
}
