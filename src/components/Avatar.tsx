import { senderName } from "./format";

/** Initials on a colour that stays the same for a given sender. Decorative: the name is always written beside it. */
export function Avatar({ from }: { from: string }) {
  const name = senderName(from);
  const words = name.split(/[\s@._-]+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((w) => w?.match(/[\p{L}\p{N}]/u)?.[0] ?? "").join("");
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) % 997;
  // A class, not a style attribute: the content security policy blocks inline styles.
  return (
    <span className={`avatar a${hash % 6}`} aria-hidden="true">
      {initials.toUpperCase() || "?"}
    </span>
  );
}
