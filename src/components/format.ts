export const senderName = (from: string) => from.replace(/<[^>]*>/, "").replace(/"/g, "").trim() || from.replace(/[<>]/g, "");

export function shortDate(ms: number, now = new Date()) {
  const d = new Date(ms);
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Separates a reply from the earlier mail quoted underneath it. */
export function splitQuoted(body: string): [string, string] {
  const lines = body.split("\n");
  // Where the run of ">" and blank lines at the very end begins.
  let tail = lines.length;
  while (tail > 0 && /^\s*(>|$)/.test(lines[tail - 1])) tail--;
  const at = lines.findIndex(
    (line, i) =>
      /^\s*(On .{5,200} wrote:|-{3,}\s*(Original|Forwarded) [Mm]essage\s*-{3,})\s*$/.test(line) ||
      (i >= tail && /^\s*>/.test(line)),
  );
  // If everything is quoted, show it rather than an empty message.
  if (at <= 0 || !lines.slice(0, at).join("").trim()) return [body, ""];
  return [lines.slice(0, at).join("\n").trimEnd(), lines.slice(at).join("\n")];
}

export const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export const longDate = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
