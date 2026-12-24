import crypto from "node:crypto";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  extractPaperAnswerKeys,
  normalizeIntegrityConfig,
  stripQuestionSecrets,
} from "@/lib/exam-integrity";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import {
  DEFAULT_INSTITUTE,
  DEFAULT_SAMPLE_PAPER,
  SAMPLE_SCERT_SSLC_ML_PAPER,
} from "@/lib/sample-data";
import { normalizeRegisterNumber } from "@/lib/storage";
import {
  ExamDeliveryMode,
  ExamIntegrityConfig,
  ExamPassage,
  ExamPresetSection,
  ExamTimerMode,
  Institute,
  InstituteBranding,
  Paper,
  PublicQuizQuestion,
  QuestionAnswerKeyEntry,
  QuestionItem,
  Submission,
} from "@/types/schema";

export interface ServerAttemptSession {
  paperId: string;
  registerNumberNormalized: string;
  sessionToken: string;
  startedAt: string;
  expiresAt: string;
  durationSeconds: number;
  mode: ExamIntegrityConfig["mode"];
  questionIds: string[];
  sectionDeadlines?: Record<string, string>;
}

declare global {
  var __parikshaproServerPapers: Map<string, Paper> | undefined;
  var __parikshaproServerAttempts: Map<string, ServerAttemptSession> | undefined;
  var __parikshaproServerSubmissions: Map<string, Submission> | undefined;
}

function getServerPaperMap(): Map<string, Paper> {
  if (!globalThis.__parikshaproServerPapers) {
    const map = new Map<string, Paper>();
    map.set(DEFAULT_SAMPLE_PAPER.id, DEFAULT_SAMPLE_PAPER);
    map.set(SAMPLE_SCERT_SSLC_ML_PAPER.id, SAMPLE_SCERT_SSLC_ML_PAPER);
    globalThis.__parikshaproServerPapers = map;
  }
  return globalThis.__parikshaproServerPapers;
}

function getServerAttemptMap(): Map<string, ServerAttemptSession> {
  if (!globalThis.__parikshaproServerAttempts) {
    globalThis.__parikshaproServerAttempts = new Map<
      string,
      ServerAttemptSession
    >();
  }
  return globalThis.__parikshaproServerAttempts;
}

function getServerSubmissionMap(): Map<string, Submission> {
  if (!globalThis.__parikshaproServerSubmissions) {
    globalThis.__parikshaproServerSubmissions = new Map<string, Submission>();
  }
  return globalThis.__parikshaproServerSubmissions;
}

export function registerServerLocalPaper(paper: Paper): void {
  if (!paper?.id) return;
  getServerPaperMap().set(paper.id, paper);
}

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedServiceToken: { token: string; expMs: number } | null = null;

async function getServiceAccountAccessToken(): Promise<{
  token: string;
  projectId: string;
} | null> {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawJson) return null;

  let creds: ServiceAccountCreds;
  try {
    creds = JSON.parse(rawJson) as ServiceAccountCreds;
  } catch {
    return null;
  }
  if (!creds.client_email || !creds.private_key || !creds.project_id) {
    return null;
  }

  if (cachedServiceToken && cachedServiceToken.expMs > Date.now() + 60_000) {
    return { token: cachedServiceToken.token, projectId: creds.project_id };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" })
  ).toString("base64url");
  const claim = Buffer.from(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  ).toString("base64url");

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = signer
    .sign(creds.private_key.replace(/\\n/g, "\n"))
    .toString("base64url");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${signature}`,
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) return null;

  cachedServiceToken = {
    token: data.access_token,
    expMs: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return { token: data.access_token, projectId: creds.project_id };
}

function decodeFirestoreRestValue(val: unknown): unknown {
  if (!val || typeof val !== "object") return undefined;
  const obj = val as Record<string, unknown>;
  if ("stringValue" in obj) return String(obj.stringValue);
  if ("integerValue" in obj) return Number(obj.integerValue);
  if ("doubleValue" in obj) return Number(obj.doubleValue);
  if ("booleanValue" in obj) return Boolean(obj.booleanValue);
  if ("nullValue" in obj) return null;
  if ("timestampValue" in obj) return String(obj.timestampValue);
  if ("arrayValue" in obj) {
    const arr = (obj.arrayValue as { values?: unknown[] })?.values || [];
    return arr.map(decodeFirestoreRestValue);
  }
  if ("mapValue" in obj) {
    const fields =
      (obj.mapValue as { fields?: Record<string, unknown> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchKeyDocViaServiceAccount(
  paperId: string
): Promise<Record<string, QuestionAnswerKeyEntry> | null> {
  const auth = await getServiceAccountAccessToken();
  if (!auth) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    auth.projectId
  )}/databases/(default)/documents/paper_keys/${encodeURIComponent(paperId)}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${auth.token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as { fields?: Record<string, unknown> };
    const decoded = decodeFirestoreRestValue({
      mapValue: { fields: raw.fields || {} },
    }) as { keys?: Record<string, QuestionAnswerKeyEntry> } | undefined;
    return decoded?.keys || null;
  } catch {
    return null;
  }
}

export interface LoadedExamForServer {
  paperId: string;
  instituteId: string;
  title: string;
  examTitle: string;
  durationMinutes: number;
  maxMarks: number;
  language: Paper["language"];
  pattern: string;
  courseId?: string;
  courseName?: string;
  batchCode?: string;
  batchId?: string;
  branchId?: string;
  facultyId?: string;
  facultyName?: string;
  isPublished: boolean;
  positiveMark: number;
  negativeMark: number;
  deliveryMode?: ExamDeliveryMode;
  timerMode?: ExamTimerMode;
  sections?: ExamPresetSection[];
  passages?: Record<string, ExamPassage>;
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  qualifyingPercent?: number;
  integrityConfig: ExamIntegrityConfig;
  branding: InstituteBranding;
  publicQuestions: PublicQuizQuestion[];
  answerKeys: Record<string, QuestionAnswerKeyEntry>;
}

export async function loadExamAuthoritativeOnServer(
  paperId: string
): Promise<LoadedExamForServer | null> {
  const db = getFirestoreDb();
  if (db) {
    try {
      const paperSnap = await withFirestoreTimeout(
        getDoc(doc(db, "papers", paperId)),
        5000,
        "Load public paper"
      );
      if (paperSnap.exists()) {
        const data = paperSnap.data() as Record<string, unknown>;
        const rawQuestions = Array.isArray(data.questions)
          ? (data.questions as QuestionItem[])
          : [];
        const publicQuestions = rawQuestions.map(stripQuestionSecrets);

        // Fetch server-only answer keys (Service Account REST first, then client Firestore fallback)
        let answerKeys: Record<string, QuestionAnswerKeyEntry> | null =
          await fetchKeyDocViaServiceAccount(paperId);

        if (!answerKeys) {
          try {
            const keySnap = await withFirestoreTimeout(
              getDoc(doc(db, "paper_keys", paperId)),
              4000,
              "Load paper keys"
            );
            if (keySnap.exists()) {
              const kData = keySnap.data() as {
                keys?: Record<string, QuestionAnswerKeyEntry>;
              };
              if (kData?.keys) answerKeys = kData.keys;
            }
          } catch {
            // Fall through to legacy inline keys or local cache
          }
        }

        if (!answerKeys) {
          // Legacy backward-compatibility if paper was saved before key separation
          const legacyKeys: Record<string, QuestionAnswerKeyEntry> = {};
          let hasAnyLegacyKey = false;
          for (const q of rawQuestions) {
            if (q.correctAnswer) {
              hasAnyLegacyKey = true;
              legacyKeys[q.id] = {
                correctAnswer: q.correctAnswer,
                marks: q.marks || 1,
                questionType: q.questionType || "mcq",
                ...(q.cbtType ? { cbtType: q.cbtType } : {}),
                ...(Array.isArray(q.correctOptions)
                  ? { correctOptions: q.correctOptions }
                  : {}),
                ...(q.numericalAnswer
                  ? { numericalAnswer: q.numericalAnswer }
                  : {}),
                ...(q.sectionId ? { sectionId: q.sectionId } : {}),
                ...(typeof q.penaltyNum === "number"
                  ? { penaltyNum: q.penaltyNum }
                  : {}),
                ...(typeof q.penaltyDen === "number"
                  ? { penaltyDen: q.penaltyDen }
                  : {}),
                ...(q.msqScoring ? { msqScoring: q.msqScoring } : {}),
                explanation: q.explanation || "",
                ...(q.explanation_ml ? { explanation_ml: q.explanation_ml } : {}),
                ...(q.explanation_en ? { explanation_en: q.explanation_en } : {}),
                ...(Array.isArray(q.solution_steps)
                  ? { solution_steps: q.solution_steps }
                  : {}),
              };
            }
          }
          if (hasAnyLegacyKey) {
            answerKeys = legacyKeys;
          } else {
            const localPaper = getServerPaperMap().get(paperId);
            if (localPaper) {
              answerKeys = extractPaperAnswerKeys(localPaper);
            }
          }
        }

        const snapshotBrand = (data.brandingSnapshot ||
          {}) as Partial<InstituteBranding>;
        const pos = Number(
          (data.markingScheme as { positiveMark?: number } | undefined)
            ?.positiveMark ??
            data.positiveMark ??
            1
        );
        const neg = Number(
          (data.markingScheme as { negativeMark?: number } | undefined)
            ?.negativeMark ??
            data.negativeMark ??
            0
        );

        const branding: InstituteBranding = {
          ...DEFAULT_INSTITUTE,
          ...snapshotBrand,
          examTitle:
            typeof data.examTitle === "string"
              ? data.examTitle
              : snapshotBrand.examTitle || String(data.title || "Mock Exam"),
          durationMinutes: Number(
            data.durationMinutes || snapshotBrand.durationMinutes || 15
          ),
          maxMarks: Number(
            data.maxMarks || snapshotBrand.maxMarks || publicQuestions.length
          ),
        };

        if (publicQuestions.length > 0 && answerKeys) {
          return {
            paperId: String(data.id || paperId),
            instituteId: String(data.instituteId || DEFAULT_INSTITUTE.id),
            title: String(data.title || "Mock Examination"),
            examTitle: branding.examTitle,
            durationMinutes: branding.durationMinutes,
            maxMarks: branding.maxMarks,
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
            isPublished:
              typeof data.isPublished === "boolean" ? data.isPublished : true,
            positiveMark: pos,
            negativeMark: neg,
            deliveryMode:
              (data.deliveryMode as ExamDeliveryMode) || "OMR_PRINT",
            timerMode: (data.timerMode as ExamTimerMode) || "GLOBAL",
            sections: Array.isArray(data.sections)
              ? (data.sections as ExamPresetSection[])
              : undefined,
            passages:
              data.passages && typeof data.passages === "object"
                ? (data.passages as Record<string, ExamPassage>)
                : undefined,
            virtualCalculator: Boolean(data.virtualCalculator),
            conditionalBonusUnlock:
              data.conditionalBonusUnlock &&
              typeof data.conditionalBonusUnlock === "object"
                ? (data.conditionalBonusUnlock as {
                    baseCount: number;
                    bonusCount: number;
                  })
                : undefined,
            qualifyingPercent:
              typeof data.qualifyingPercent === "number"
                ? data.qualifyingPercent
                : undefined,
            integrityConfig: normalizeIntegrityConfig(
              data.integrityConfig as Partial<ExamIntegrityConfig> | undefined
            ),
            branding,
            publicQuestions,
            answerKeys,
          };
        }
      }
    } catch {
      // Fall through to in-memory server paper map
    }
  }

  const localPaper = getServerPaperMap().get(paperId);
  if (!localPaper) return null;

  const pos =
    localPaper.markingScheme?.positiveMark ?? localPaper.positiveMark ?? 1;
  const neg =
    localPaper.markingScheme?.negativeMark ??
    localPaper.negativeMark ??
    (localPaper.pattern === "Kerala PSC" ? 0.33 : 0);

  return {
    paperId: localPaper.id,
    instituteId: localPaper.instituteId || DEFAULT_INSTITUTE.id,
    title: localPaper.title,
    examTitle: localPaper.examTitle || localPaper.title,
    durationMinutes: localPaper.durationMinutes || 15,
    maxMarks: localPaper.maxMarks || localPaper.questions.length,
    language: localPaper.language,
    pattern: localPaper.pattern,
    courseId: localPaper.courseId,
    courseName: localPaper.courseName,
    batchCode: localPaper.batchCode,
    batchId: localPaper.batchId,
    branchId: localPaper.branchId,
    facultyId: localPaper.facultyId,
    facultyName: localPaper.facultyName,
    isPublished: localPaper.isPublished ?? true,
    positiveMark: pos,
    negativeMark: neg,
    deliveryMode: localPaper.deliveryMode || "OMR_PRINT",
    timerMode: localPaper.timerMode || "GLOBAL",
    sections: localPaper.sections,
    passages: localPaper.passages,
    virtualCalculator: Boolean(localPaper.virtualCalculator),
    conditionalBonusUnlock: localPaper.conditionalBonusUnlock,
    qualifyingPercent: localPaper.qualifyingPercent,
    integrityConfig: normalizeIntegrityConfig(localPaper.integrityConfig),
    branding: {
      ...DEFAULT_INSTITUTE,
      examTitle: localPaper.examTitle || localPaper.title,
      durationMinutes: localPaper.durationMinutes || 15,
      maxMarks: localPaper.maxMarks || localPaper.questions.length,
    },
    publicQuestions: localPaper.questions.map(stripQuestionSecrets),
    answerKeys: extractPaperAnswerKeys(localPaper),
  };
}

export async function checkServerDuplicateRegister(
  paperId: string,
  registerNumber: string
): Promise<boolean> {
  const norm = normalizeRegisterNumber(registerNumber);
  if (!norm) return false;
  if (getServerSubmissionMap().has(`${paperId}::${norm}`)) {
    return true;
  }

  const db = getFirestoreDb();
  if (!db) return false;
  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, "papers", paperId, "submissions", `reg_${norm}`)),
      4000,
      "Check duplicate submission"
    );
    return snap.exists();
  } catch {
    return false;
  }
}

export async function saveServerAttemptSession(
  session: ServerAttemptSession
): Promise<void> {
  const key = `${session.paperId}::${session.registerNumberNormalized}`;
  getServerAttemptMap().set(key, session);

  const db = getFirestoreDb();
  if (!db) return;

  try {
    await withFirestoreTimeout(
      setDoc(
        doc(
          db,
          "papers",
          session.paperId,
          "attempts",
          `reg_${session.registerNumberNormalized}`
        ),
        {
          ...session,
          activeSessionToken: session.sessionToken,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
      4000,
      "Save attempt session"
    );
  } catch {
    // Non-fatal in local mode
  }
}

export async function getServerAttemptSession(
  paperId: string,
  registerNumber: string
): Promise<ServerAttemptSession | null> {
  const norm = normalizeRegisterNumber(registerNumber);
  if (!norm) return null;
  const memKey = `${paperId}::${norm}`;
  const mem = getServerAttemptMap().get(memKey);

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDoc(doc(db, "papers", paperId, "attempts", `reg_${norm}`)),
        4000,
        "Fetch attempt session"
      );
      if (snap.exists()) {
        return snap.data() as ServerAttemptSession;
      }
    } catch {
      // Fall through to memory
    }
  }
  return mem || null;
}

export async function saveServerSubmission(
  paperId: string,
  submission: Submission
): Promise<{ savedToCloud: boolean; duplicateError?: string }> {
  const norm = normalizeRegisterNumber(submission.registerNumber);
  const memKey = `${paperId}::${norm}`;
  if (getServerSubmissionMap().has(memKey)) {
    return {
      savedToCloud: false,
      duplicateError: `Register Number "${submission.registerNumber}" has already submitted this exam.`,
    };
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const subRef = doc(db, "papers", paperId, "submissions", submission.id);
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(subRef);
        if (existing.exists()) {
          throw new Error("DUPLICATE_REGISTER_NUMBER");
        }
        tx.set(
          subRef,
          stripUndefined({
            ...submission,
            registerNumberNormalized: norm,
            timestamp: serverTimestamp(),
          }) as Record<string, unknown>
        );
      });
      getServerSubmissionMap().set(memKey, submission);
      return { savedToCloud: true };
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === "DUPLICATE_REGISTER_NUMBER"
      ) {
        return {
          savedToCloud: false,
          duplicateError: `Register Number "${submission.registerNumber}" has already submitted this exam.`,
        };
      }
    }
  }

  getServerSubmissionMap().set(memKey, submission);
  return { savedToCloud: false };
}

/**
 * Authoritative OMR / teacher-confirmed upsert by normalized Roll No / Register Number.
 * Rejects duplicate entries with `duplicateError` unless `overwriteConfirmed === true`.
 */
export async function upsertServerSubmission(
  paperId: string,
  submission: Submission,
  overwriteConfirmed = false
): Promise<{
  savedToCloud: boolean;
  updatedExisting: boolean;
  duplicateError?: string;
}> {
  const norm = normalizeRegisterNumber(submission.registerNumber);
  const memKey = `${paperId}::${norm}`;
  const existsInMemory = getServerSubmissionMap().has(memKey);

  if (existsInMemory && !overwriteConfirmed) {
    return {
      savedToCloud: false,
      updatedExisting: false,
      duplicateError: `Roll No "${submission.registerNumber}" already has a graded sheet for this exam. Confirm overwrite to replace it.`,
    };
  }

  let updatedExisting = existsInMemory;
  const db = getFirestoreDb();
  if (db) {
    try {
      const subRef = doc(db, "papers", paperId, "submissions", submission.id);
      const existingSnap = await withFirestoreTimeout(
        getDoc(subRef),
        4000,
        "Check existing submission"
      );
      if (existingSnap.exists()) {
        if (!overwriteConfirmed) {
          return {
            savedToCloud: false,
            updatedExisting: false,
            duplicateError: `Roll No "${submission.registerNumber}" already has a graded sheet for this exam. Confirm overwrite to replace it.`,
          };
        }
        updatedExisting = true;
      }

      await withFirestoreTimeout(
        setDoc(
          subRef,
          stripUndefined({
            ...submission,
            registerNumberNormalized: norm,
            timestamp: serverTimestamp(),
          }) as Record<string, unknown>,
          { merge: true }
        ),
        5000,
        "Upsert OMR submission"
      );
      getServerSubmissionMap().set(memKey, submission);
      return { savedToCloud: true, updatedExisting };
    } catch {
      // Fall through to in-memory update if Firestore is unreachable in local mode
    }
  }

  getServerSubmissionMap().set(memKey, submission);
  return { savedToCloud: false, updatedExisting };
}

export async function loadSubmissionsForPaperOnServer(
  paperId: string
): Promise<Submission[]> {
  const byId = new Map<string, Submission>();

  for (const [k, v] of getServerSubmissionMap().entries()) {
    if (k.startsWith(`${paperId}::`)) {
      byId.set(v.id, v);
    }
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(query(collection(db, "papers", paperId, "submissions"), limit(500))),
        5000,
        "Load paper submissions"
      );
      snap.forEach((d) => {
        const data = d.data() as Partial<Submission>;
        byId.set(d.id, {
          ...data,
          id: d.id,
          paperId,
          registerNumber: String(data.registerNumber || d.id),
          name: String(data.name || "Candidate"),
          phone: String(data.phone || ""),
          score: Number(data.score ?? 0),
          maxScore: Number(data.maxScore ?? 0),
          correctCount: Number(data.correctCount ?? 0),
          wrongCount: Number(data.wrongCount ?? 0),
          skippedCount: Number(data.skippedCount ?? 0),
          timeTakenSeconds: Number(data.timeTakenSeconds ?? 0),
          submittedAt: String(data.submittedAt || new Date().toISOString()),
        });
      });
    } catch {
      // Keep memory fallback
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.timeTakenSeconds - b.timeTakenSeconds;
  });
}

export async function loadInstituteOnServer(
  instituteId: string
): Promise<Institute | null> {
  if (!instituteId) return null;
  const db = getFirestoreDb();
  if (!db) return null;
  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, "institutes", instituteId)),
      4000,
      "Load institute"
    );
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
    // Ignore
  }
  return null;
}

export async function loadInstituteDatasetOnServer(instituteId: string): Promise<{
  institute: Institute | null;
  papers: Paper[];
  submissionsByPaper: Record<string, Submission[]>;
}> {
  const institute = await loadInstituteOnServer(instituteId);
  const paperMap = new Map<string, Paper>();
  for (const p of getServerPaperMap().values()) {
    if (!instituteId || p.instituteId === instituteId) {
      paperMap.set(p.id, p);
    }
  }

  const db = getFirestoreDb();
  if (db && instituteId) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(
          query(
            collection(db, "papers"),
            where("instituteId", "==", instituteId),
            limit(100)
          )
        ),
        5000,
        "Load institute papers"
      );
      snap.forEach((d) => {
        const data = d.data() as Partial<Paper>;
        paperMap.set(d.id, {
          ...data,
          id: String(data.id || d.id),
          instituteId: String(data.instituteId || instituteId),
          title: String(data.title || "Untitled Exam"),
          language: data.language || "Malayalam",
          pattern: String(data.pattern || "Kerala PSC"),
          isPublished: data.isPublished ?? true,
          markingScheme: data.markingScheme || {
            positiveMark: data.positiveMark ?? 1,
            negativeMark: data.negativeMark ?? 0,
          },
          createdAt: String(data.createdAt || new Date().toISOString()),
          questions: Array.isArray(data.questions) ? data.questions : [],
        });
      });
    } catch {
      // Fall back to in-memory server papers
    }
  }

  const papers = Array.from(paperMap.values());
  const submissionsByPaper: Record<string, Submission[]> = {};
  await Promise.all(
    papers.map(async (p) => {
      submissionsByPaper[p.id] = await loadSubmissionsForPaperOnServer(p.id);
    })
  );

  return { institute, papers, submissionsByPaper };
}
