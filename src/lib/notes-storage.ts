import { SegregatedNoteDocument } from "@/types/schema";

const NOTES_STORAGE_KEY = "parikshapro_segregated_notes_v1";
const NOTES_UPDATED_EVENT = "parikshapro-notes-updated";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function getSavedNotesLocal(): SegregatedNoteDocument[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SegregatedNoteDocument[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNoteLocal(note: SegregatedNoteDocument): boolean {
  if (!isBrowser()) return false;
  try {
    const existing = getSavedNotesLocal();
    const filtered = existing.filter((item) => item.id !== note.id);
    const updated = [note, ...filtered].slice(0, 40);
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(NOTES_UPDATED_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function findSavedNoteByIdLocal(
  noteId: string
): SegregatedNoteDocument | null {
  if (!noteId) return null;
  const list = getSavedNotesLocal();
  return list.find((n) => n.id === noteId) || null;
}

export function deleteSavedNoteLocal(
  noteId: string
): SegregatedNoteDocument[] {
  const remaining = getSavedNotesLocal().filter((n) => n.id !== noteId);
  if (isBrowser()) {
    try {
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(remaining));
      window.dispatchEvent(new CustomEvent(NOTES_UPDATED_EVENT));
    } catch {
      // Ignore storage quota errors
    }
  }
  return remaining;
}
