const PRESERVED_ACRONYMS = new Set([
  "PSC",
  "SCERT",
  "NCERT",
  "LDC",
  "LGS",
  "KAS",
  "IAS",
  "IPS",
  "AI",
  "IT",
  "KTET",
  "SET",
  "NET",
  "SSC",
  "RRB",
  "UPSC",
  "HSST",
  "HSA",
  "LP",
  "UP",
]);

export function fixInstituteSpelling(name: string): string {
  return name.replace(/\bTution\b/gi, "Tuition");
}

export function toInstituteTitleCase(name: string): string {
  const trimmed = fixInstituteSpelling(name.trim());
  if (!trimmed) return "";
  return trimmed
    .split(/\s+/)
    .map((word) => {
      const cleanUpper = word.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (cleanUpper && PRESERVED_ACRONYMS.has(cleanUpper)) {
        return word.toUpperCase();
      }
      const first = word.charAt(0);
      const rest = word.slice(1);
      if (/[a-zA-Z]/.test(first)) {
        return first.toUpperCase() + rest.toLowerCase();
      }
      return word;
    })
    .join(" ");
}
