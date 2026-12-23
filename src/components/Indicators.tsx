import { Tag } from "lucide-react";
import { signalsFor } from "@/lib/insights";
import { CATEGORY_LABELS, type Label, type ThreadRow } from "@/lib/types";

/** The reasons a conversation deserves attention, in the order they matter. */
export function Indicators({ row, labels = [] }: { row: ThreadRow; labels?: Label[] }) {
  const s = signalsFor(row);
  const c = row.classification;
  return (
    <span className="indicators">
      {s.urgent && <span className="flag urgent">Urgent</span>}
      {row.handled && <span className="tag">{row.handled.until ? "Snoozed" : "Done"}</span>}
      {c?.deadline && !row.handled && !c.categories.includes("spam") && <span className="flag deadline">{c.deadline}</span>}
      {s.awaitingReply && <span className="flag reply">{s.unanswered ? "Unanswered" : "Needs reply"}</span>}
      {!s.awaitingReply && s.followUp && <span className="flag reply">Follow up</span>}
      {c?.categories
        .filter((x) => x !== "urgent" && x !== "follow_up")
        .map((x) => (
          <span key={x} className="tag">
            <i className={`dot c-${x}`} />
            {CATEGORY_LABELS[x]}
          </span>
        ))}
      {labels
        .filter((l) => row.labelIds.includes(l.id))
        .map((l) => (
          <span key={l.id} className="tag">
            <Tag size={11} aria-hidden /> {l.name}
          </span>
        ))}
    </span>
  );
}
