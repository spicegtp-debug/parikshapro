import { Submission } from "@/types/schema";

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDurationMmSs(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function downloadRankListCsv(
  entries: Submission[],
  paperTitle: string
): void {
  if (typeof window === "undefined") return;

  const headers = [
    "Rank",
    "Register Number",
    "Name",
    "Phone",
    "Score",
    "Max Score",
    "Correct",
    "Wrong",
    "Skipped",
    "Time Taken",
    "Submitted Time",
  ];

  const rows = entries.map((entry, idx) => {
    return [
      idx + 1,
      entry.registerNumber,
      entry.name,
      entry.phone || "—",
      entry.score,
      entry.maxScore,
      entry.correctCount,
      entry.wrongCount,
      entry.skippedCount,
      formatDurationMmSs(entry.timeTakenSeconds),
      entry.submittedAt,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  const csvContent = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeSlug =
    paperTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "parikshapro";
  link.href = url;
  link.setAttribute("download", `${safeSlug}-rank-list.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
