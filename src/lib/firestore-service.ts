import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  extractPaperAnswerKeys,
  normalizeIntegrityConfig,
  stripQuestionSecrets,
} from "@/lib/exam-integrity";
import {
  getErrorMessage,
  getFirestoreDb,
  isFirebaseConfigured,
  stripUndefined,
  withFirestoreTimeout,
} from "@/lib/firebase";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  addLeaderboardEntry,
  deleteSavedPaper,
  findSavedPaperById,
  getActiveInstitute,
  getActivePaper,
  getAllInstitutesLocal,
  getBranding,
  getLeaderboard,
  getOrCreateInstituteId,
  hasDuplicateRegisterNumberLocal,
  normalizeRegisterNumber,
  upsertInstituteLocal,
  upsertLeaderboardEntry,
} from "@/lib/storage";
import {
  deleteSavedNoteLocal,
  findSavedNoteByIdLocal,
  getSavedNotesLocal,
  saveNoteLocal,
} from "@/lib/notes-storage";
import {
  Institute,
  InstituteBranding,
  Paper,
  SegregatedNoteDocument,
  Submission,
} from "@/types/schema";

export function maskPhoneNumber(rawPhone: string): string {
  const clean = rawPhone.trim();
  if (!clean) return "—";
  if (clean.length >= 6) {
    return `${clean.slice(0, 5)}***${clean.slice(-2)}`;
  }
  return clean;
}

export async function fetchAllInstitutes(): Promise<Institute[]> {
  const localList = getAllInstitutesLocal();
  const db = getFirestoreDb();
  if (!db) return localList;

  try {
    const snap = await withFirestoreTimeout(
      getDocs(collection(db, "institutes")),
      5000,
      "Fetch institutes"
    );
    if (snap.empty) return localList;

    const cloudMap = new Map<string, Institute>();
    for (const item of localList) {
      cloudMap.set(item.id, item);
    }
    snap.forEach((d) => {
      const data = d.data() as Partial<Institute>;
      const merged: Institute = {
        ...DEFAULT_INSTITUTE,
        ...data,
        id: String(data.id || d.id),
        subscription: {
          ...DEFAULT_INSTITUTE.subscription,
          ...(data.subscription || {}),
        },
      };
      cloudMap.set(merged.id, merged);
    });
    return Array.from(cloudMap.values());
  } catch {
    return localList;
  }
}

export async function upsertInstituteWithResult(
  institute: Institute
): Promise<{ ok: boolean; error?: string }> {
  upsertInstituteLocal(institute);
  const db = getFirestoreDb();
  if (!db) return { ok: false };

  try {
    const payload = stripUndefined({
      ...institute,
      updatedAt: new Date().toISOString(),
    });
    await withFirestoreTimeout(
      setDoc(doc(db, "institutes", institute.id), payload, { merge: true }),
      5000,
      "Save institute"
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) };
  }
}

export async function upsertInstitute(institute: Institute): Promise<boolean> {
  const res = await upsertInstituteWithResult(institute);
  return res.ok;
}

export async function syncInstituteToFirestore(
  branding: InstituteBranding
): Promise<string | null> {
  const currentInst = getActiveInstitute();
  const updatedInst: Institute = {
    ...currentInst,
    ...branding,
    id: currentInst.id || getOrCreateInstituteId(),
    updatedAt: new Date().toISOString(),
  };
  const saved = await upsertInstitute(updatedInst);
  return saved ? updatedInst.id : null;
}

export async function fetchInstituteFromFirestore(
  instituteId: string
): Promise<Institute | null> {
  if (!instituteId) return null;
  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await getDoc(doc(db, "institutes", instituteId));
      if (snap.exists()) {
        const data = snap.data() as Partial<Institute>;
        return {
          ...DEFAULT_INSTITUTE,
          ...data,
          id: String(data.id || instituteId),
          subscription: {
            ...DEFAULT_INSTITUTE.subscription,
            ...(data.subscription || {}),
          },
        };
      }
    } catch {
      // Fall back to local
    }
  }

  const localList = getAllInstitutesLocal();
  return localList.find((item) => item.id === instituteId) || null;
}

export async function syncPaperToFirestore(
  paper: Paper,
  branding?: InstituteBranding
): Promise<boolean> {
  if (typeof window !== "undefined") {
    void fetch("/api/quiz/register-local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paper }),
    }).catch(() => {});
  }

  const db = getFirestoreDb();
  if (!db) return false;

  const activeInst = getActiveInstitute();
  const activeBranding = branding || getBranding();
  const instituteId = paper.instituteId || activeInst.id;

  try {
    await upsertInstitute({
      ...activeInst,
      ...activeBranding,
      id: instituteId,
      updatedAt: new Date().toISOString(),
    });

    const rawQuestions = paper.questions || [];
    // Public exam document stores stripped questions (NO answer keys or explanations)
    let publicQuestionsForMainDoc = rawQuestions.map(stripQuestionSecrets);
    const integrityConfig = normalizeIntegrityConfig(paper.integrityConfig);

    const basePaperDoc: Record<string, unknown> = {
      id: paper.id,
      instituteId,
      title: paper.title,
      examTitle: activeBranding.examTitle || paper.title,
      durationMinutes: paper.durationMinutes || activeBranding.durationMinutes || 15,
      maxMarks: activeBranding.maxMarks || rawQuestions.length,
      language: paper.language,
      pattern: paper.pattern,
      courseId: paper.courseId || "",
      courseName: paper.courseName || "",
      batchCode: paper.batchCode || "",
      batchId: paper.batchId || "",
      branchId: paper.branchId || "",
      facultyId: paper.facultyId || "",
      facultyName: paper.facultyName || "",
      subjectMode: paper.subjectMode || "general",
      deliveryMode: paper.deliveryMode || "OMR_PRINT",
      timerMode: paper.timerMode || "GLOBAL",
      sections: paper.sections,
      passages: paper.passages,
      virtualCalculator: Boolean(paper.virtualCalculator),
      conditionalBonusUnlock: paper.conditionalBonusUnlock,
      qualifyingPercent: paper.qualifyingPercent,
      integrityConfig,
      isPublished: paper.isPublished ?? true,
      markingScheme: paper.markingScheme || {
        positiveMark: paper.positiveMark ?? 1,
        negativeMark:
          paper.negativeMark ?? (paper.pattern === "Kerala PSC" ? 0.33 : 0),
      },
      positiveMark:
        paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1,
      negativeMark:
        paper.markingScheme?.negativeMark ??
        paper.negativeMark ??
        (paper.pattern === "Kerala PSC" ? 0.33 : 0),
      sourceSummary: paper.sourceSummary || "",
      usedFallback: Boolean(paper.usedFallback),
      questions: publicQuestionsForMainDoc,
      brandingSnapshot: activeBranding,
      createdAt: paper.createdAt,
      updatedAt: new Date().toISOString(),
    };

    // Guard against Firestore's 1 MB document size limit by offloading
    // embedded diagram data URLs into `papers/{paperId}/diagrams/{questionId}`
    // whenever the serialized paper payload exceeds ~820 KB.
    const serializedSize = new TextEncoder().encode(
      JSON.stringify(stripUndefined(basePaperDoc))
    ).length;

    if (serializedSize > 820_000) {
      const diagramEntries: Array<{ questionId: string; dataUrl: string }> =
        [];
      publicQuestionsForMainDoc = publicQuestionsForMainDoc.map((q) => {
        if (q.diagram_data_url) {
          diagramEntries.push({
            questionId: q.id,
            dataUrl: q.diagram_data_url,
          });
          const rest = { ...q };
          delete rest.diagram_data_url;
          return {
            ...rest,
            has_diagram: true,
          };
        }
        return q;
      });

      if (diagramEntries.length > 0) {
        const nowIso = new Date().toISOString();
        await Promise.all(
          diagramEntries.map((entry) =>
            setDoc(
              doc(db, "papers", paper.id, "diagrams", entry.questionId),
              {
                questionId: entry.questionId,
                diagram_data_url: entry.dataUrl,
                updatedAt: nowIso,
              },
              { merge: true }
            )
          )
        );
      }

      basePaperDoc.questions = publicQuestionsForMainDoc;
    }

    await setDoc(
      doc(db, "papers", paper.id),
      stripUndefined(basePaperDoc) as Record<string, unknown>,
      { merge: true }
    );

    // Write answer keys & explanations to separate server-isolated `paper_keys/{paperId}` doc
    await setDoc(
      doc(db, "paper_keys", paper.id),
      stripUndefined({
        paperId: paper.id,
        instituteId,
        keys: extractPaperAnswerKeys(paper),
        updatedAt: new Date().toISOString(),
      }) as Record<string, unknown>,
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}

export async function deletePaperFromFirestoreAndLocal(
  paperId: string
): Promise<{ remaining: Paper[]; deletedFromCloud: boolean }> {
  const remaining = deleteSavedPaper(paperId);
  const db = getFirestoreDb();
  if (!db) {
    return { remaining, deletedFromCloud: false };
  }

  try {
    await deleteDoc(doc(db, "papers", paperId));
    return { remaining, deletedFromCloud: true };
  } catch {
    return { remaining, deletedFromCloud: false };
  }
}

export async function fetchPaperFromFirestore(paperId: string): Promise<{
  paper: Paper;
  institute: Institute;
  fromCloud: boolean;
} | null> {
  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await getDoc(doc(db, "papers", paperId));
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const snapshotBrand = (data.brandingSnapshot ||
          {}) as Partial<InstituteBranding>;
        const instituteId =
          typeof data.instituteId === "string" && data.instituteId
            ? data.instituteId
            : DEFAULT_INSTITUTE.id;

        const cloudInst = await fetchInstituteFromFirestore(instituteId);
        const resolvedInstitute: Institute = {
          ...(cloudInst || DEFAULT_INSTITUTE),
          ...snapshotBrand,
          ...(cloudInst ? {
            instituteName: cloudInst.instituteName,
            subtitle: cloudInst.subtitle,
            phone: cloudInst.phone,
            logoBase64: cloudInst.logoBase64 || snapshotBrand.logoBase64 || "",
            whiteLabelMode: cloudInst.whiteLabelMode,
            subscription: cloudInst.subscription,
          } : {}),
          id: instituteId,
          examTitle:
            typeof data.examTitle === "string"
              ? data.examTitle
              : snapshotBrand.examTitle ||
                cloudInst?.examTitle ||
                DEFAULT_INSTITUTE.examTitle,
          durationMinutes:
            typeof data.durationMinutes === "number"
              ? data.durationMinutes
              : snapshotBrand.durationMinutes ||
                cloudInst?.durationMinutes ||
                15,
          maxMarks:
            typeof data.maxMarks === "number"
              ? data.maxMarks
              : snapshotBrand.maxMarks || cloudInst?.maxMarks || 5,
        };

        const rawScheme = (data.markingScheme || {}) as Partial<{
          positiveMark: number;
          negativeMark: number;
        }>;
        const pos =
          typeof rawScheme.positiveMark === "number"
            ? rawScheme.positiveMark
            : typeof data.positiveMark === "number"
            ? data.positiveMark
            : 1;
        const neg =
          typeof rawScheme.negativeMark === "number"
            ? rawScheme.negativeMark
            : typeof data.negativeMark === "number"
            ? data.negativeMark
            : 0;

        const paper: Paper = {
          id: String(data.id || paperId),
          instituteId,
          title: String(data.title || "Mock Examination"),
          examTitle:
            typeof data.examTitle === "string" ? data.examTitle : undefined,
          durationMinutes:
            typeof data.durationMinutes === "number"
              ? data.durationMinutes
              : undefined,
          maxMarks:
            typeof data.maxMarks === "number" ? data.maxMarks : undefined,
          language: (data.language as Paper["language"]) || "Malayalam",
          pattern: String(data.pattern || "Kerala PSC"),
          courseId:
            typeof data.courseId === "string" ? data.courseId : undefined,
          courseName:
            typeof data.courseName === "string" ? data.courseName : undefined,
          batchCode:
            typeof data.batchCode === "string" ? data.batchCode : undefined,
          batchId:
            typeof data.batchId === "string" ? data.batchId : undefined,
          branchId:
            typeof data.branchId === "string" ? data.branchId : undefined,
          facultyId:
            typeof data.facultyId === "string" ? data.facultyId : undefined,
          facultyName:
            typeof data.facultyName === "string"
              ? data.facultyName
              : undefined,
          subjectMode:
            data.subjectMode === "pcm_numerical" ? "pcm_numerical" : "general",
          deliveryMode:
            (data.deliveryMode as Paper["deliveryMode"]) || "OMR_PRINT",
          timerMode: (data.timerMode as Paper["timerMode"]) || "GLOBAL",
          sections: Array.isArray(data.sections)
            ? (data.sections as Paper["sections"])
            : undefined,
          passages:
            data.passages && typeof data.passages === "object"
              ? (data.passages as Paper["passages"])
              : undefined,
          virtualCalculator: Boolean(data.virtualCalculator),
          conditionalBonusUnlock:
            data.conditionalBonusUnlock &&
            typeof data.conditionalBonusUnlock === "object"
              ? (data.conditionalBonusUnlock as Paper["conditionalBonusUnlock"])
              : undefined,
          qualifyingPercent:
            typeof data.qualifyingPercent === "number"
              ? data.qualifyingPercent
              : undefined,
          isPublished:
            typeof data.isPublished === "boolean" ? data.isPublished : true,
          markingScheme: { positiveMark: pos, negativeMark: neg },
          positiveMark: pos,
          negativeMark: neg,
          integrityConfig: data.integrityConfig
            ? normalizeIntegrityConfig(
                data.integrityConfig as Partial<Paper["integrityConfig"]>
              )
            : undefined,
          createdAt: String(data.createdAt || new Date().toISOString()),
          sourceSummary:
            typeof data.sourceSummary === "string"
              ? data.sourceSummary
              : undefined,
          usedFallback: Boolean(data.usedFallback),
          questions: Array.isArray(data.questions)
            ? (data.questions as Paper["questions"])
            : [],
        };

        // Re-hydrate answer keys & explanations for Teacher views if `paper_keys/{paperId}` is accessible
        if (paper.questions.some((q) => !q.correctAnswer)) {
          try {
            const keySnap = await getDoc(doc(db, "paper_keys", paperId));
            if (keySnap.exists()) {
              const kData = keySnap.data() as {
                keys?: Record<
                  string,
                  {
                    correctAnswer?: string;
                    cbtType?: Paper["questions"][number]["cbtType"];
                    correctOptions?: string[];
                    numericalAnswer?: Paper["questions"][number]["numericalAnswer"];
                    sectionId?: string;
                    penaltyNum?: number;
                    penaltyDen?: number;
                    msqScoring?: Paper["questions"][number]["msqScoring"];
                    marks?: number;
                    explanation?: string;
                    explanation_ml?: string;
                    explanation_en?: string;
                    solution_steps?: string[];
                    source_fact?: string;
                  }
                >;
              };
              const keysMap = kData?.keys || {};
              paper.questions = paper.questions.map((q) => {
                const k = keysMap[q.id];
                if (!k) return q;
                return {
                  ...q,
                  correctAnswer: k.correctAnswer || q.correctAnswer || "A",
                  ...(k.cbtType ? { cbtType: k.cbtType } : {}),
                  ...(Array.isArray(k.correctOptions)
                    ? { correctOptions: k.correctOptions }
                    : {}),
                  ...(k.numericalAnswer
                    ? { numericalAnswer: k.numericalAnswer }
                    : {}),
                  ...(k.sectionId ? { sectionId: k.sectionId } : {}),
                  ...(typeof k.penaltyNum === "number"
                    ? { penaltyNum: k.penaltyNum }
                    : {}),
                  ...(typeof k.penaltyDen === "number"
                    ? { penaltyDen: k.penaltyDen }
                    : {}),
                  ...(k.msqScoring ? { msqScoring: k.msqScoring } : {}),
                  marks: k.marks ?? q.marks,
                  explanation: k.explanation ?? q.explanation ?? "",
                  ...(k.explanation_ml
                    ? { explanation_ml: k.explanation_ml }
                    : {}),
                  ...(k.explanation_en
                    ? { explanation_en: k.explanation_en }
                    : {}),
                  ...(Array.isArray(k.solution_steps)
                    ? { solution_steps: k.solution_steps }
                    : {}),
                  ...(k.source_fact ? { source_fact: k.source_fact } : {}),
                };
              });
            }
          } catch {
            // Fall back cleanly if client rules disallow reading paper_keys
          }
        }

        if (
          paper.questions.some(
            (q) => q.has_diagram && !q.diagram_data_url
          )
        ) {
          try {
            const diagSnap = await getDocs(
              collection(db, "papers", paperId, "diagrams")
            );
            const diagMap = new Map<string, string>();
            diagSnap.forEach((d) => {
              const docData = d.data();
              if (typeof docData.diagram_data_url === "string") {
                diagMap.set(
                  String(docData.questionId || d.id),
                  docData.diagram_data_url
                );
              }
            });
            if (diagMap.size > 0) {
              paper.questions = paper.questions.map((q) => {
                const offloaded = diagMap.get(q.id);
                return offloaded && !q.diagram_data_url
                  ? { ...q, diagram_data_url: offloaded, has_diagram: true }
                  : q;
              });
            }
          } catch {
            // Non-fatal: continue with inline paper data
          }
        }

        if (paper.questions.length > 0) {
          return { paper, institute: resolvedInstitute, fromCloud: true };
        }
      }
    } catch {
      // Fall through to localStorage fallback
    }
  }

  const saved = findSavedPaperById(paperId);
  const localPaper =
    saved || (getActivePaper().id === paperId ? getActivePaper() : null);
  if (localPaper) {
    const localInsts = getAllInstitutesLocal();
    const matchedInst =
      localInsts.find((i) => i.id === localPaper.instituteId) ||
      getActiveInstitute();
    return { paper: localPaper, institute: matchedInst, fromCloud: false };
  }
  return null;
}

export async function checkDuplicateRegisterNumber(
  paperId: string,
  registerNumber: string
): Promise<boolean> {
  const norm = normalizeRegisterNumber(registerNumber);
  if (!norm) return false;

  if (hasDuplicateRegisterNumberLocal(paperId, norm)) {
    return true;
  }

  const db = getFirestoreDb();
  if (!db) return false;

  try {
    const subDoc = await getDoc(
      doc(db, "papers", paperId, "submissions", `reg_${norm}`)
    );
    return subDoc.exists();
  } catch {
    return false;
  }
}

export async function submitQuizToFirestore(
  paperId: string,
  submission: Submission
): Promise<{
  savedToCloud: boolean;
  duplicateError?: string;
  submissionId: string;
}> {
  const norm = normalizeRegisterNumber(submission.registerNumber);
  if (!norm) {
    return {
      savedToCloud: false,
      duplicateError: "Valid Register Number is required.",
      submissionId: submission.id,
    };
  }

  if (hasDuplicateRegisterNumberLocal(paperId, norm)) {
    return {
      savedToCloud: false,
      duplicateError: `Register Number "${submission.registerNumber}" has already submitted this exam.`,
      submissionId: submission.id,
    };
  }

  const db = getFirestoreDb();
  const docId = `reg_${norm}`;

  if (db) {
    try {
      const subRef = doc(db, "papers", paperId, "submissions", docId);
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(subRef);
        if (existing.exists()) {
          throw new Error("DUPLICATE_REGISTER_NUMBER");
        }
        tx.set(subRef, {
          paperId,
          instituteId: submission.instituteId || "",
          registerNumber: submission.registerNumber.trim().toUpperCase(),
          registerNumberNormalized: norm,
          name: submission.name,
          phone: submission.phone,
          maskedPhone:
            submission.maskedPhone || maskPhoneNumber(submission.phone),
          score: submission.score,
          maxScore: submission.maxScore,
          correctCount: submission.correctCount,
          wrongCount: submission.wrongCount,
          skippedCount: submission.skippedCount,
          timeTakenSeconds: submission.timeTakenSeconds,
          pattern: submission.pattern || "",
          courseId: submission.courseId || "",
          batchId: submission.batchId || "",
          branchId: submission.branchId || "",
          facultyId: submission.facultyId || "",
          facultyName: submission.facultyName || "",
          sectionBreakdown: submission.sectionBreakdown,
          questionAttempts: submission.questionAttempts,
          submittedAt: submission.submittedAt,
          timestamp: serverTimestamp(),
        });
      });

      addLeaderboardEntry({ ...submission, id: docId }, paperId);
      return { savedToCloud: true, submissionId: docId };
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === "DUPLICATE_REGISTER_NUMBER"
      ) {
        return {
          savedToCloud: false,
          duplicateError: `Register Number "${submission.registerNumber}" has already submitted this exam.`,
          submissionId: docId,
        };
      }
      addLeaderboardEntry({ ...submission, id: docId }, paperId);
      return { savedToCloud: false, submissionId: docId };
    }
  }

  addLeaderboardEntry({ ...submission, id: docId }, paperId);
  return { savedToCloud: false, submissionId: docId };
}

/**
 * Teacher-facing OMR / manual score saver that appends or updates by Register Number.
 */
export async function upsertSubmissionForPaper(
  paperId: string,
  submission: Submission
): Promise<{
  savedToCloud: boolean;
  updatedExisting: boolean;
  submissionId: string;
}> {
  const norm = normalizeRegisterNumber(submission.registerNumber);
  const docId = norm ? `reg_${norm}` : submission.id;
  const entry: Submission = { ...submission, id: docId };

  const { updatedExisting } = upsertLeaderboardEntry(entry, paperId);

  const db = getFirestoreDb();
  if (db) {
    try {
      await setDoc(
        doc(db, "papers", paperId, "submissions", docId),
        stripUndefined({
          paperId,
          instituteId: entry.instituteId || "",
          registerNumber: entry.registerNumber.trim().toUpperCase(),
          registerNumberNormalized: norm,
          rollNo: entry.rollNo || entry.registerNumber.trim().toUpperCase(),
          name: entry.name,
          phone: entry.phone,
          maskedPhone: entry.maskedPhone || maskPhoneNumber(entry.phone),
          score: entry.score,
          maxScore: entry.maxScore,
          correctCount: entry.correctCount,
          wrongCount: entry.wrongCount,
          skippedCount: entry.skippedCount,
          timeTakenSeconds: entry.timeTakenSeconds,
          source: entry.source || "MANUAL",
          setCode: entry.setCode,
          pattern: entry.pattern || "",
          courseId: entry.courseId,
          batchId: entry.batchId,
          branchId: entry.branchId,
          facultyId: entry.facultyId,
          facultyName: entry.facultyName,
          passedQualifying: entry.passedQualifying,
          sectionBreakdown: entry.sectionBreakdown,
          questionAttempts: entry.questionAttempts,
          submittedAt: entry.submittedAt,
          timestamp: serverTimestamp(),
        }),
        { merge: true }
      );
      return { savedToCloud: true, updatedExisting, submissionId: docId };
    } catch {
      return { savedToCloud: false, updatedExisting, submissionId: docId };
    }
  }

  return { savedToCloud: false, updatedExisting, submissionId: docId };
}

export function subscribeToPaperSubmissions(
  paperId: string,
  onUpdate: (entries: Submission[], source: "firestore" | "local") => void
): () => void {
  const db = getFirestoreDb();
  if (!db || !isFirebaseConfigured()) {
    onUpdate(getLeaderboard(paperId), "local");
    const syncLocal = () => onUpdate(getLeaderboard(paperId), "local");
    window.addEventListener("parikshapro-leaderboard-updated", syncLocal);
    window.addEventListener("storage", syncLocal);
    return () => {
      window.removeEventListener("parikshapro-leaderboard-updated", syncLocal);
      window.removeEventListener("storage", syncLocal);
    };
  }

  const q = query(
    collection(db, "papers", paperId, "submissions"),
    orderBy("score", "desc"),
    limit(500)
  );

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const entries: Submission[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const phone = String(data.phone || "");
        return {
          id: d.id,
          paperId,
          instituteId:
            typeof data.instituteId === "string" ? data.instituteId : undefined,
          registerNumber: String(data.registerNumber || d.id),
          name: String(data.name || data.studentName || "Candidate"),
          phone,
          maskedPhone:
            typeof data.maskedPhone === "string"
              ? data.maskedPhone
              : maskPhoneNumber(phone),
          score: Number(data.score ?? 0),
          maxScore: Number(data.maxScore ?? 0),
          correctCount: Number(data.correctCount ?? 0),
          wrongCount: Number(data.wrongCount ?? 0),
          skippedCount: Number(data.skippedCount ?? 0),
          timeTakenSeconds: Number(data.timeTakenSeconds ?? 0),
          submittedAt: String(data.submittedAt || new Date().toISOString()),
          source:
            data.source === "ONLINE_QUIZ" ||
            data.source === "OMR_SCAN" ||
            data.source === "MANUAL"
              ? data.source
              : undefined,
          setCode:
            data.setCode === "A" ||
            data.setCode === "B" ||
            data.setCode === "C" ||
            data.setCode === "D"
              ? data.setCode
              : undefined,
          rollNo: typeof data.rollNo === "string" ? data.rollNo : undefined,
          pattern: typeof data.pattern === "string" ? data.pattern : "",
          courseId:
            typeof data.courseId === "string" ? data.courseId : undefined,
          batchId:
            typeof data.batchId === "string" ? data.batchId : undefined,
          branchId:
            typeof data.branchId === "string" ? data.branchId : undefined,
          facultyId:
            typeof data.facultyId === "string" ? data.facultyId : undefined,
          facultyName:
            typeof data.facultyName === "string"
              ? data.facultyName
              : undefined,
          passedQualifying:
            typeof data.passedQualifying === "boolean"
              ? data.passedQualifying
              : undefined,
          sectionBreakdown: Array.isArray(data.sectionBreakdown)
            ? (data.sectionBreakdown as Submission["sectionBreakdown"])
            : undefined,
          markedForReviewIds: Array.isArray(data.markedForReviewIds)
            ? (data.markedForReviewIds as string[])
            : undefined,
          integrityAudit:
            data.integrityAudit && typeof data.integrityAudit === "object"
              ? (data.integrityAudit as Submission["integrityAudit"])
              : undefined,
          questionTelemetry: Array.isArray(data.questionTelemetry)
            ? (data.questionTelemetry as Submission["questionTelemetry"])
            : undefined,
          questionAttempts: Array.isArray(data.questionAttempts)
            ? (data.questionAttempts as Submission["questionAttempts"])
            : undefined,
        };
      });

      entries.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.timeTakenSeconds - b.timeTakenSeconds;
      });

      onUpdate(entries, "firestore");
    },
    () => {
      onUpdate(getLeaderboard(paperId), "local");
    }
  );

  return unsubscribe;
}

/**
 * Single-device session lock watcher (`papers/{paperId}/attempts/reg_{norm}.activeSessionToken`).
 * Triggers `onSessionConflict` immediately if another tab/device takes over the student's exam session.
 */
export function subscribeToAttemptSessionLock(
  paperId: string,
  registerNumber: string,
  localSessionToken: string,
  onSessionConflict: (otherToken: string) => void
): () => void {
  const norm = normalizeRegisterNumber(registerNumber);
  const db = getFirestoreDb();
  if (!db || !isFirebaseConfigured() || !norm || !localSessionToken) {
    return () => {};
  }

  const ref = doc(db, "papers", paperId, "attempts", `reg_${norm}`);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { activeSessionToken?: string; sessionToken?: string };
      const remoteToken = data.activeSessionToken || data.sessionToken;
      if (remoteToken && remoteToken !== localSessionToken) {
        onSessionConflict(remoteToken);
      }
    },
    () => {
      // Ignore transient listener errors
    }
  );
}

export async function saveSegregatedNoteToFirestore(
  note: SegregatedNoteDocument
): Promise<boolean> {
  const instId = note.instituteId || getOrCreateInstituteId();
  const normalized: SegregatedNoteDocument = {
    ...note,
    instituteId: instId,
    updatedAt: new Date().toISOString(),
  };
  saveNoteLocal(normalized);

  const db = getFirestoreDb();
  if (!db) return false;

  try {
    await withFirestoreTimeout(
      setDoc(
        doc(db, "institutes", instId, "notes", normalized.id),
        stripUndefined({ ...normalized }) as Record<string, unknown>,
        { merge: true }
      )
    );
    return true;
  } catch {
    return false;
  }
}

export async function fetchSegregatedNotesForInstitute(
  instituteId?: string
): Promise<{ notes: SegregatedNoteDocument[]; fromCloud: boolean }> {
  const instId = instituteId || getOrCreateInstituteId();
  const localNotes = getSavedNotesLocal();
  const db = getFirestoreDb();
  if (!db) {
    return { notes: localNotes, fromCloud: false };
  }

  try {
    const snap = await withFirestoreTimeout(
      getDocs(collection(db, "institutes", instId, "notes"))
    );
    const cloudNotes: SegregatedNoteDocument[] = snap.docs
      .map((d) => d.data() as SegregatedNoteDocument)
      .filter((n) => n && typeof n.id === "string" && Array.isArray(n.topics));

    const mergedMap = new Map<string, SegregatedNoteDocument>();
    for (const ln of localNotes) mergedMap.set(ln.id, ln);
    for (const cn of cloudNotes) {
      mergedMap.set(cn.id, cn);
      saveNoteLocal(cn);
    }

    const merged = Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
    );
    return { notes: merged, fromCloud: true };
  } catch {
    return { notes: localNotes, fromCloud: false };
  }
}

export async function fetchSegregatedNoteById(
  noteId: string,
  instituteId?: string
): Promise<{ note: SegregatedNoteDocument | null; fromCloud: boolean }> {
  const localMatch = findSavedNoteByIdLocal(noteId);
  const instId = instituteId || localMatch?.instituteId || getOrCreateInstituteId();
  const db = getFirestoreDb();
  if (!db) {
    return { note: localMatch, fromCloud: false };
  }

  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, "institutes", instId, "notes", noteId))
    );
    if (snap.exists()) {
      const cloudNote = snap.data() as SegregatedNoteDocument;
      if (cloudNote && Array.isArray(cloudNote.topics)) {
        saveNoteLocal(cloudNote);
        return { note: cloudNote, fromCloud: true };
      }
    }
  } catch {
    // Fall back to local match
  }
  return { note: localMatch, fromCloud: false };
}

export async function deleteSegregatedNote(
  noteId: string,
  instituteId?: string
): Promise<{ remaining: SegregatedNoteDocument[]; deletedFromCloud: boolean }> {
  const existing = findSavedNoteByIdLocal(noteId);
  const instId = instituteId || existing?.instituteId || getOrCreateInstituteId();
  const remaining = deleteSavedNoteLocal(noteId);
  const db = getFirestoreDb();
  if (!db) {
    return { remaining, deletedFromCloud: false };
  }
  try {
    await withFirestoreTimeout(
      deleteDoc(doc(db, "institutes", instId, "notes", noteId))
    );
    return { remaining, deletedFromCloud: true };
  } catch {
    return { remaining, deletedFromCloud: false };
  }
}
