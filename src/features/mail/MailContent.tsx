import { createElement, type ReactNode } from "react";
import type { MailNode } from "../../core/mail/mailHtml";

/**
 * Disegna il corpo di un'email già ripulito (`core/mail/mailHtml.ts`) con React: niente innerHTML. I link si aprono
 * nel browser di sistema (il clic lo prende `core/system/externalLinks.ts`); il titolo mostra dove portano davvero.
 */
function render(nodes: MailNode[], prefix: string): ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${prefix}${i}`;
    if (typeof node === "string") return node;
    if (node.tag === "img") {
      return (
        <span key={key} className="mail-img" title={node.alt || undefined}>
          {node.alt || "immagine"}
        </span>
      );
    }
    if (node.tag === "br" || node.tag === "hr") return createElement(node.tag, { key });
    const props: Record<string, unknown> = { key };
    if (node.tag === "a" && node.href) {
      props.href = node.href;
      props.title = node.href;
      props.rel = "noreferrer noopener";
    }
    if (node.colSpan) props.colSpan = node.colSpan;
    if (node.rowSpan) props.rowSpan = node.rowSpan;
    const el = createElement(node.tag, node.tag === "table" ? {} : props, ...render(node.children, `${key}.`));
    // una tabella di dati larga scorre da sola, senza allargare l'email
    return node.tag === "table" ? (
      <div key={key} className="mail-table">
        {el}
      </div>
    ) : (
      el
    );
  });
}

function MailContent({ nodes, text }: { nodes: MailNode[]; text: boolean }) {
  return <div className={text ? "mail-body mail-body--text" : "mail-body"}>{render(nodes, "")}</div>;
}

export default MailContent;
