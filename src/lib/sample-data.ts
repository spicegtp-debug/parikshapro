import { getExamPresetById } from "@/lib/exam-presets";
import {
  ExamLanguage,
  ExamPattern,
  Institute,
  InstituteBranding,
  Paper,
  QuestionItem,
  QuestionType,
  Submission,
} from "@/types/schema";

export const DEFAULT_INSTITUTE_ID = "inst-kannur-psc";

export const DEFAULT_BRANDING: InstituteBranding = {
  instituteName: "Kannur PSC Academy",
  subtitle: "Bank Road, Kannur - 670001",
  phone: "+91 98470 12345",
  email: "director@kannurpsc.in",
  examTitle: "Kerala PSC Special Mock Test",
  durationMinutes: 15,
  maxMarks: 5,
  logoBase64: "",
  brandColor: "#0B132B",
  whiteLabelMode: true,
};

export const DEFAULT_INSTITUTE: Institute = {
  id: DEFAULT_INSTITUTE_ID,
  ...DEFAULT_BRANDING,
  subscription: {
    plan: "trial",
    status: "active",
    validUntil: "2026-12-20T17:10:00.000Z",
    maxStudentsPerExam: 250,
    trialStartedAt: "2026-12-17T17:10:00.000Z",
    trialPapersUsed: 1,
  },
  createdAt: "2026-12-17T17:10:00.000Z",
};

export const DEFAULT_INSTITUTES_SEED: Institute[] = [
  DEFAULT_INSTITUTE,
  {
    id: "inst-malabar-scert",
    instituteName: "Malabar SCERT Centre",
    subtitle: "Mavoor Road, Kozhikode - 673001",
    phone: "+91 94460 55443",
    examTitle: "SSLC & KEAM Model Assessment",
    durationMinutes: 30,
    maxMarks: 40,
    logoBase64: "",
    whiteLabelMode: true,
    subscription: {
      plan: "annual",
      status: "active",
      validUntil: "2027-12-31T23:59:59.000Z",
      maxStudentsPerExam: 500,
    },
    createdAt: "2026-12-10T00:00:00.000Z",
  },
];

export const SAMPLE_PSC_MALAYALAM_QUESTIONS: QuestionItem[] = [
  {
    id: "psc-ml-1",
    questionType: "mcq",
    marks: 1,
    question:
      "താഴെ പറയുന്ന പ്രസ്താവനകൾ പരിശോധിക്കുക:\n(i) 1888-ൽ അരുവിപ്പുറം ശിവപ്രതിഷ്ഠ നടത്തിയത് ശ്രീനാരായണ ഗുരുവാണ്.\n(ii) 1903-ൽ എസ്.എൻ.ഡി.പി. യോഗം സ്ഥാപിതമായപ്പോൾ കുമാരനാശാൻ ആയിരുന്നു ആദ്യത്തെ ജനറൽ സെക്രട്ടറി.\nശരിയായ പ്രസ്താവന/പ്രസ്താവനകൾ ഏത്?",
    options: {
      A: "(i) മാത്രം ശരിയാണ്",
      B: "(ii) മാത്രം ശരിയാണ്",
      C: "(i)-ഉം (ii)-ഉം ശരിയാണ്",
      D: "രണ്ടും തെറ്റാണ്",
    },
    correctAnswer: "C",
    explanation:
      "1888-ലെ ശിവരാത്രി ദിനത്തിലാണ് ശ്രീനാരായണ ഗുരു അരുവിപ്പുറത്ത് ശിവപ്രതിഷ്ഠ നടത്തിയത്. 1903 മെയ് 15-ന് എസ്.എൻ.ഡി.പി. യോഗം രൂപീകരിച്ചപ്പോൾ ശ്രീനാരായണ ഗുരു ആദ്യ സ്ഥിരം അധ്യക്ഷനും മഹാകവി കുമാരനാശാൻ ആദ്യ ജനറൽ സെക്രട്ടറിയുമായിരുന്നു.",
  },
  {
    id: "psc-ml-2",
    questionType: "mcq",
    marks: 1,
    question:
      "കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദിയായ പെരിയാറിനെക്കുറിച്ചുള്ള താഴെ പറയുന്ന പ്രസ്താവനകളിൽ ശരിയല്ലാത്തത് ഏത്?",
    options: {
      A: "കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദിയാണ് പെരിയാർ (244 കി.മീ.)",
      B: "'കേരളത്തിന്റെ ജീവരേഖ' എന്നറിയപ്പെടുന്ന നദിയാണ് പെരിയാർ",
      C: "പെരിയാർ പൂർണ്ണമായും കാസർഗോഡ് ജില്ലയിലൂടെ ഒഴുകുന്നു",
      D: "ഇടുക്കി, മുല്ലപ്പെരിയാർ അണക്കെട്ടുകൾ പെരിയാർ നദീതടത്തിലാണ്",
    },
    correctAnswer: "C",
    explanation:
      "പെരിയാർ പ്രധാനമായും ഇടുക്കി, എറണാകുളം ജില്ലകളിലൂടെയാണ് ഒഴുകുന്നത് (കാസർഗോഡ് ജില്ലയിലൂടെയല്ല). കേരളത്തിലെ ഏറ്റവും വലിയ ജലവൈദ്യുത പദ്ധതിയായ ഇടുക്കി പദ്ധതി പെരിയാറിലാണ്.",
  },
  {
    id: "psc-ml-3",
    questionType: "mcq",
    marks: 1,
    question:
      "ഇന്ത്യൻ ഭരണഘടനയുമായി ബന്ധപ്പെട്ട താഴെ പറയുന്ന പ്രസ്താവനകൾ പരിഗണിക്കുക:\n(i) ആർട്ടിക്കിൾ 21A വിദ്യാഭ്യാസത്തിനുള്ള അവകാശം ഉറപ്പുനൽകുന്നു.\n(ii) 2002-ലെ 86-ാം ഭരണഘടനാ ഭേദഗതിയിലൂടെയാണ് ഇത് മൗലികാവകാശമാക്കിയത്.\n(iii) 6 മുതൽ 14 വയസ്സുവരെയുള്ള കുട്ടികൾക്കാണ് സൗജന്യവും നിർബന്ധിതവുമായ വിദ്യാഭ്യാസം ലഭിക്കുന്നത്.\nമുകളിൽ നൽകിയിട്ടുള്ളവയിൽ ശരിയായവ ഏതെല്ലാം?",
    options: {
      A: "(i)-ഉം (ii)-ഉം മാത്രം",
      B: "(ii)-ഉം (iii)-ഉം മാത്രം",
      C: "(i), (ii), (iii) എന്നിവയെല്ലാം ശരിയാണ്",
      D: "(i) മാത്രം",
    },
    correctAnswer: "C",
    explanation:
      "86-ാം ഭരണഘടനാ ഭേദഗതി (2002) വഴി ഭരണഘടനയുടെ ഭാഗം III-ൽ ആർട്ടിക്കിൾ 21A കൂട്ടിച്ചേർത്തു. ഇതുപ്രകാരം 6-നും 14-നും ഇടയിൽ പ്രായമുള്ള എല്ലാ കുട്ടികൾക്കും സൗജന്യവും നിർബന്ധിതവുമായ വിദ്യാഭ്യാസം മൗലികാവകാശമാണ്.",
  },
  {
    id: "psc-ml-4",
    questionType: "mcq",
    marks: 1,
    question:
      "1936 നവംബർ 12-ന് ചരിത്രപ്രസിദ്ധമായ ക്ഷേത്രപ്രവേശന വിളംബരം പുറപ്പെടുവിച്ച തിരുവിതാംകൂർ ഭരണാധികാരി ആരായിരുന്നു?",
    options: {
      A: "ശ്രീമൂലം തിരുനാൾ",
      B: "ശ്രീ ചിത്തിര തിരുനാൾ ബാലരാമവർമ്മ",
      C: "സ്വാതി തിരുനാൾ",
      D: "വിശാഖം തിരുനാൾ",
    },
    correctAnswer: "B",
    explanation:
      "1936 നവംബർ 12-ന് ശ്രീ ചിത്തിര തിരുനാൾ ബാലരാമവർമ്മ മഹാരാജാവാണ് ക്ഷേത്രപ്രവേശന വിളംബരം പുറപ്പെടുവിച്ചത്. അന്ന് സർ സി.പി. രാമസ്വാമി അയ്യർ ആയിരുന്നു തിരുവിതാംകൂർ ദിവാൻ.",
  },
  {
    id: "psc-ml-5",
    questionType: "mcq",
    marks: 1,
    question:
      "താഴെ പറയുന്നവയിൽ മനുഷ്യശരീരത്തിലെ 'മാസ്റ്റർ ഗ്രന്ഥി' (Master Gland) എന്നറിയപ്പെടുന്നതും തലച്ചോറിന്റെ അടിഭാഗത്ത് സ്ഥിതി ചെയ്യുന്നതുമായ അന്തഃസ്രാവി ഗ്രന്ഥി ഏത്?",
    options: {
      A: "തൈറോയ്ഡ് ഗ്രന്ഥി (Thyroid Gland)",
      B: "പിറ്റ്യൂട്ടറി ഗ്രന്ഥി (Pituitary Gland)",
      C: "അഡ്രീനൽ ഗ്രന്ഥി (Adrenal Gland)",
      D: "പാൻക്രിയാസ് (Pancreas)",
    },
    correctAnswer: "B",
    explanation:
      "മറ്റ് അന്തഃസ്രാവി ഗ്രന്ഥികളുടെ പ്രവർത്തനത്തെ നിയന്ത്രിക്കുന്നതിനാൽ പിറ്റ്യൂട്ടറി ഗ്രന്ഥിയെ (പീയൂഷ ഗ്രന്ഥി) 'മാസ്റ്റർ ഗ്രന്ഥി' എന്ന് വിളിക്കുന്നു. ഹൈപ്പോതലാമസിന് തൊട്ടുതാഴെയായി ഇത് സ്ഥിതി ചെയ്യുന്നു.",
  },
];

export const DEFAULT_SAMPLE_PAPER: Paper = {
  id: "sample-psc-ml-paper",
  instituteId: DEFAULT_INSTITUTE_ID,
  title: "Kerala PSC Sample Paper (Malayalam)",
  language: "Malayalam",
  pattern: "Kerala PSC",
  courseId: "psc-degree",
  courseName: "Degree Level Prelims",
  isPublished: true,
  markingScheme: { positiveMark: 1, negativeMark: 0.33 },
  positiveMark: 1,
  negativeMark: 0.33,
  createdAt: "2026-12-17T00:00:00.000Z",
  sourceSummary:
    "Kerala Renaissance, Geography, Indian Constitution, Travancore History & SCERT Science",
  usedFallback: false,
  questions: SAMPLE_PSC_MALAYALAM_QUESTIONS,
};

export const SAMPLE_SCERT_SSLC_ML_QUESTIONS: QuestionItem[] = [
  {
    id: "sslc-ml-1",
    questionType: "mcq",
    marks: 1,
    question:
      "പ്രകാശസംശ്ലേഷണത്തിന്റെ പ്രകാശഘട്ടം (Light Reaction) ഹരിതകണത്തിന്റെ ഏത് ഭാഗത്താണ് നടക്കുന്നത്?",
    options: {
      A: "സ്ട്രോമ (Stroma)",
      B: "ഗ്രാന (Grana)",
      C: "കോശഭിത്തി (Cell Wall)",
      D: "മൈറ്റോകോൺഡ്രിയ (Mitochondria)",
    },
    correctAnswer: "B",
    explanation:
      "SCERT Class 10 ജീവശാസ്ത്രം: പ്രകാശഘട്ടം ഹരിതകണത്തിലെ ഗ്രാനയിലും ഇരുണ്ടഘട്ടം സ്ട്രോമയിലുമാണ് നടക്കുന്നത്.",
  },
  {
    id: "sslc-ml-2",
    questionType: "mcq",
    marks: 1,
    question:
      "ഓമിന്റെ നിയമം (Ohm's Law) അനുസരിച്ച് താപനില സ്ഥിരമായിരിക്കുമ്പോൾ ചാലകത്തിലൂടെയുള്ള കറന്റ് (I) ഏതിന് നേർ അനുപാതത്തിലാണ്?",
    options: {
      A: "പ്രതിരോധം (Resistance)",
      B: "പൊട്ടൻഷ്യൽ വ്യത്യാസം (Potential Difference, V)",
      C: "ചാലകത്തിന്റെ നീളം",
      D: "സാന്ദ്രത",
    },
    correctAnswer: "B",
    explanation:
      "V = I × R. താപനില സ്ഥിരമായിരിക്കുമ്പോൾ വൈദ്യുത പ്രവാഹം പൊട്ടൻഷ്യൽ വ്യത്യാസത്തിന് നേർ അനുപാതത്തിലായിരിക്കും.",
  },
  {
    id: "sslc-ml-3",
    questionType: "mcq",
    marks: 1,
    question:
      "ശുദ്ധജലത്തിന്റെ pH മൂല്യം (25°C താപനിലയിൽ) എത്രയാണ്?",
    options: {
      A: "5",
      B: "7",
      C: "9",
      D: "14",
    },
    correctAnswer: "B",
    explanation:
      "SCERT Class 10 രസതന്ത്രം: ശുദ്ധജലം നിർവീര്യമാണ് (Neutral), അതിനാൽ pH മൂല്യം 7 ആണ്.",
  },
  {
    id: "sslc-ml-4",
    questionType: "fill_blank",
    marks: 1,
    question:
      "വൈദ്യുത പ്രവാഹത്തിന്റെ S.I. യൂണിറ്റ് ________ ആണ്.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "ആമ്പിയർ (Ampere / A)",
    explanation:
      "വൈദ്യുത പ്രവാഹ തീവ്രത അളക്കുന്ന S.I. യൂണിറ്റ് ആമ്പിയർ (A) ആണ്.",
  },
  {
    id: "sslc-ml-5",
    questionType: "fill_blank",
    marks: 1,
    question:
      "രക്തത്തിലെ പഞ്ചസാരയുടെ അളവ് നിയന്ത്രിക്കുന്ന പാൻക്രിയാസ് ഉൽപാദിപ്പിക്കുന്ന ഹോർമോൺ ________ ആണ്.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "ഇൻസുലിൻ (Insulin)",
    explanation:
      "പാൻക്രിയാസിലെ ഐലറ്റ്സ് ഓഫ് ലാംഗർഹാൻസിലെ ബീറ്റാ കോശങ്ങൾ ഇൻസുലിൻ ഉൽപാദിപ്പിക്കുന്നു.",
  },
  {
    id: "sslc-ml-6",
    questionType: "short",
    marks: 2,
    question:
      "ഹരിതഗൃഹ പ്രഭാവം (Greenhouse Effect) എന്നാൽ എന്ത്? ഇതിന് കാരണമാകുന്ന രണ്ട് പ്രധാന വാതകങ്ങളുടെ പേരെഴുതുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "ഭൂമിയുടെ അന്തരീക്ഷത്തിലെ ചില വാതകങ്ങൾ ഭൂമിയിൽ നിന്ന് തിരികെ പോകുന്ന താപവികിരണങ്ങളെ ആഗിരണം ചെയ്ത് ഭൂമിയെ ചൂടുപിടിപ്പിക്കുന്ന പ്രതിഭാസമാണ് ഹരിതഗൃഹ പ്രഭാവം. പ്രധാന വാതകങ്ങൾ: കാർബൺ ഡൈ ഓക്സൈഡ് (CO₂), മീഥെയ്ൻ (CH₄).",
    explanation:
      "SCERT Marking Scheme (2 Marks): നിർവചനം (1 mark) + രണ്ട് ഹരിതഗൃഹ വാതകങ്ങൾ (1 mark).",
  },
  {
    id: "sslc-ml-7",
    questionType: "short",
    marks: 2,
    question:
      "ഫ്ലെമിങ്ങിന്റെ ഇടതുകൈ നിയമം (Fleming's Left-Hand Rule) പ്രസ്താവിക്കുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "ഇടതുകൈയിലെ തള്ളവിരൽ, ചൂണ്ടുവിരൽ, നടുവിരൽ എന്നിവ പരസ്പരം ലംബമായി പിടിക്കുമ്പോൾ ചൂണ്ടുവിരൽ കാന്തികക്ഷേത്രത്തിന്റെ ദിശയും നടുവിരൽ വൈദ്യുതപ്രവാഹത്തിന്റെ ദിശയും സൂചിപ്പിക്കുന്നുവെങ്കിൽ തള്ളവിരൽ ചാലകത്തിന്മേലുള്ള ബലത്തിന്റെ ദിശയെ സൂചിപ്പിക്കും.",
    explanation:
      "SCERT Class 10 ഭൗതികശാസ്ത്രം (2 Marks): മൂന്ന് വിരലുകളുടെ ദിശാസൂചന വ്യക്തമായി എഴുതണം.",
  },
  {
    id: "sslc-ml-8",
    questionType: "short",
    marks: 2,
    question:
      "ജൂൾ നിയമം (Joule's Law) സമവാക്യം സഹിതം എഴുതുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "വൈദ്യുത പ്രവാഹം മൂലം ഒരു ചാലകത്തിൽ ഉൽപാദിപ്പിക്കപ്പെടുന്ന താപം (H), കറന്റിന്റെ വർഗ്ഗത്തിനും (I²), പ്രതിരോധത്തിനും (R), സമയത്തിനും (t) നേർ അനുപാതത്തിലായിരിക്കും. സമവാക്യം: H = I²Rt.",
    explanation:
      "SCERT Marking Scheme (2 Marks): നിയമം (1 mark) + സമവാക്യം H = I²Rt (1 mark).",
  },
  {
    id: "sslc-ml-9",
    questionType: "short",
    marks: 2,
    question:
      "അവതല ദർപ്പണത്തിന്റെയും (Concave Mirror) ഉത്തല ദർപ്പണത്തിന്റെയും (Convex Mirror) ഓരോ ദൈനംദിന ഉപയോഗം വീതം എഴുതുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "അവതല ദർപ്പണം: വാഹനങ്ങളുടെ ഹെഡ്‌ലൈറ്റ് / ഷേവിംഗ് മിറർ. ഉത്തല ദർപ്പണം: വാഹനങ്ങളുടെ റിയർ-വ്യൂ മിറർ.",
    explanation:
      "SCERT Class 10 ഭൗതികശാസ്ത്രം (2 Marks): ഓരോ ശരിയായ ഉപയോഗത്തിനും 1 മാർക്ക് വീതം.",
  },
  {
    id: "sslc-ml-10",
    questionType: "short",
    marks: 2,
    question:
      "1920-ലെ നിസ്സഹകരണ പ്രസ്ഥാനത്തിന്റെ (Non-Cooperation Movement) രണ്ട് പ്രധാന പരിപാടികൾ എന്തെല്ലാമായിരുന്നു?",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "1. വിദേശ വസ്ത്രങ്ങളും ഉൽപ്പന്നങ്ങളും ബഹിഷ്കരിച്ച് ഖാദി പ്രോത്സാഹിപ്പിക്കൽ. 2. സർക്കാർ വിദ്യാലയങ്ങൾ, കോടതികൾ, ബഹുമതികൾ എന്നിവ ഉപേക്ഷിക്കൽ.",
    explanation:
      "SCERT Class 10 സാമൂഹ്യശാസ്ത്രം (2 Marks): രണ്ട് പ്രധാന പരിപാടികൾക്ക് 1 മാർക്ക് വീതം.",
  },
  {
    id: "sslc-ml-11",
    questionType: "essay",
    marks: 5,
    question:
      "കേരളത്തിലെ നവോത്ഥാന നായകരുടെ ഇടപെടലുകൾ സമൂഹത്തിലെ അസമത്വങ്ങൾ ഇല്ലാതാക്കുന്നതിൽ എത്രത്തോളം പങ്കുവഹിച്ചു? ശ്രീനാരായണ ഗുരു, അയ്യങ്കാളി എന്നിവരുടെ സംഭാവനകൾ മുൻനിർത്തി ഉപന്യസിക്കുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "ആമുഖം: 19-20 നൂറ്റാണ്ടുകളിലെ കേരളീയ സമൂഹം • ശ്രീനാരായണ ഗുരു: അരുവിപ്പുറം പ്രതിഷ്ഠ (1888), SNDP യോഗം (1903), 'ഒരു ജാതി ഒരു മതം ഒരു ദൈവം മനുഷ്യന്' • അയ്യങ്കാളി: വില്ലുവണ്ടി സമരം (1893), സാധുജന പരിപാലന സംഘം (1907), കല്ലുമാല സമരം • ഉപസംഹാരം: ആധുനിക കേരളത്തിന്റെ അടിത്തറ.",
    explanation:
      "SCERT Essay Rubric (5 Marks): ആമുഖം (1 mark), ശ്രീനാരായണ ഗുരുവിന്റെ സംഭാവനകൾ (1.5 marks), അയ്യങ്കാളിയുടെ സംഭാവനകൾ (1.5 marks), ഉപസംഹാരം (1 mark).",
  },
];

export const SAMPLE_SCERT_SSLC_ML_PAPER: Paper = {
  id: "sample-scert-sslc-ml-paper",
  instituteId: DEFAULT_INSTITUTE_ID,
  title: "SCERT SSLC (Class 10) Model Paper (Malayalam)",
  maxMarks: 20,
  language: "Malayalam",
  pattern: "School Tuition",
  courseId: "scert-sslc",
  courseName: "SCERT SSLC (Class 10)",
  questionFormats: ["mcq", "fill_blank", "short", "essay"],
  isPublished: true,
  markingScheme: { positiveMark: 1, negativeMark: 0 },
  positiveMark: 1,
  negativeMark: 0,
  createdAt: "2026-12-20T00:00:00.000Z",
  sourceSummary:
    "SCERT Class 10 Biology, Physics, Chemistry & Social Science (3 MCQ + 2 Fill + 5 Short + 1 Essay = 20 Marks)",
  usedFallback: false,
  questions: SAMPLE_SCERT_SSLC_ML_QUESTIONS,
};

export const SAMPLE_LEADERBOARD: Submission[] = [
  {
    id: "lb-1",
    paperId: "sample-psc-ml-paper",
    instituteId: DEFAULT_INSTITUTE_ID,
    registerNumber: "KNR-1001",
    name: "Anjali Krishnan",
    phone: "9847011021",
    maskedPhone: "98470***21",
    score: 5.0,
    maxScore: 5,
    correctCount: 5,
    wrongCount: 0,
    skippedCount: 0,
    timeTakenSeconds: 142,
    submittedAt: "2026-12-17T06:15:00.000Z",
    pattern: "Kerala PSC",
  },
  {
    id: "lb-2",
    paperId: "sample-psc-ml-paper",
    instituteId: DEFAULT_INSTITUTE_ID,
    registerNumber: "KNR-1002",
    name: "Muhammed Ashiq",
    phone: "9446222084",
    maskedPhone: "94462***84",
    score: 3.67,
    maxScore: 5,
    correctCount: 4,
    wrongCount: 1,
    skippedCount: 0,
    timeTakenSeconds: 198,
    submittedAt: "2026-12-17T06:30:00.000Z",
    pattern: "Kerala PSC",
  },
  {
    id: "lb-3",
    paperId: "sample-psc-ml-paper",
    instituteId: DEFAULT_INSTITUTE_ID,
    registerNumber: "KNR-1003",
    name: "Sreelakshmi Nair",
    phone: "9745133009",
    maskedPhone: "97451***09",
    score: 2.34,
    maxScore: 5,
    correctCount: 3,
    wrongCount: 2,
    skippedCount: 0,
    timeTakenSeconds: 235,
    submittedAt: "2026-12-17T06:45:00.000Z",
    pattern: "Kerala PSC",
  },
];

const ENGLISH_PSC_POOL: QuestionItem[] = [
  {
    id: "psc-en-1",
    questionType: "mcq",
    marks: 1,
    question:
      "Consider the following statements regarding the Kerala Renaissance:\n(i) Vaikunda Swamikal founded Samatwa Samajam in 1836.\n(ii) Chattampi Swamikal authored the famous work 'Pracheena Malayalam'.\nWhich of the statements given above is/are correct?",
    options: {
      A: "(i) only",
      B: "(ii) only",
      C: "Both (i) and (ii)",
      D: "Neither (i) nor (ii)",
    },
    correctAnswer: "C",
    explanation:
      "Vaikunda Swamikal established Samatwa Samajam in 1836 in Travancore, and Chattampi Swamikal wrote 'Pracheena Malayalam' challenging caste-based privileges.",
  },
  {
    id: "psc-en-2",
    questionType: "mcq",
    marks: 1,
    question:
      "Which Article of the Indian Constitution empowers the Supreme Court to issue writs for the enforcement of Fundamental Rights?",
    options: {
      A: "Article 19",
      B: "Article 32",
      C: "Article 226",
      D: "Article 356",
    },
    correctAnswer: "B",
    explanation:
      "Article 32 grants the right to Constitutional Remedies in the Supreme Court (called the 'Heart and Soul of the Constitution' by Dr. B.R. Ambedkar). High Courts issue writs under Article 226.",
  },
  {
    id: "psc-en-3",
    questionType: "mcq",
    marks: 1,
    question:
      "Examine the following statements about Kerala's physiography:\n(i) Anamudi (2695 m) is the highest peak in South India.\n(ii) Palakkad Gap connects Kerala with Tamil Nadu across the Western Ghats.\nWhich of the above is/are true?",
    options: {
      A: "(i) only",
      B: "(ii) only",
      C: "Both (i) and (ii)",
      D: "Neither (i) nor (ii)",
    },
    correctAnswer: "C",
    explanation:
      "Anamudi in Idukki district is the highest peak in the Western Ghats and South India (2,695 m). The Palakkad Gap is the major mountain pass linking Kerala and Coimbatore in Tamil Nadu.",
  },
  {
    id: "psc-en-4",
    questionType: "mcq",
    marks: 1,
    question:
      "Who among the following led the famous Kallumala Agitation (Stone Necklace Protest) of 1915?",
    options: {
      A: "Ayyankali",
      B: "Sahodaran Ayyappan",
      C: "K. Kelappan",
      D: "Mannathu Padmanabhan",
    },
    correctAnswer: "A",
    explanation:
      "Mahatma Ayyankali inspired the 1915 Kallumala Agitation at Perinad, Kollam, encouraging oppressed women to discard stone ornaments symbolizing social subjugation.",
  },
  {
    id: "psc-en-5",
    questionType: "mcq",
    marks: 1,
    question:
      "Which of the following is the primary product of photosynthesis stored in plant leaves?",
    options: {
      A: "Glycogen",
      B: "Starch",
      C: "Lactose",
      D: "Cellulose",
    },
    correctAnswer: "B",
    explanation:
      "Glucose produced during photosynthesis is converted and stored in leaves primarily as insoluble starch.",
  },
];

const BILINGUAL_PSC_POOL: QuestionItem[] = [
  {
    id: "psc-bi-1",
    questionType: "mcq",
    marks: 1,
    question_ml: "കേരളത്തിലെ ആദ്യത്തെ സമ്പൂർണ്ണ സാക്ഷരതാ നഗരം ഏതായിരുന്നു?",
    question_en: "Which was the first fully literate municipality/town in Kerala?",
    options_ml: ["കോട്ടയം", "എറണാകുളം", "തൃശ്ശൂർ", "തിരുവനന്തപുരം"],
    options_en: ["Kottayam", "Ernakulam", "Thrissur", "Thiruvananthapuram"],
    answer: "A",
    explanation_ml:
      "1989-ൽ കോട്ടയം മുനിസിപ്പാലിറ്റി ഇന്ത്യയിലെ ആദ്യത്തെ സമ്പൂർണ്ണ സാക്ഷരതാ നഗരമായി പ്രഖ്യാപിക്കപ്പെട്ടു.",
    explanation_en:
      "Kottayam municipality became India's first 100% literate town in 1989, followed by Ernakulam as the first fully literate district in 1990.",
    question:
      "കേരളത്തിലെ ആദ്യത്തെ സമ്പൂർണ്ണ സാക്ഷരതാ നഗരം ഏതായിരുന്നു?\nWhich was the first fully literate municipality/town in Kerala?",
    options: {
      A: "കോട്ടയം\nKottayam",
      B: "എറണാകുളം\nErnakulam",
      C: "തൃശ്ശൂർ\nThrissur",
      D: "തിരുവനന്തപുരം\nThiruvananthapuram",
    },
    correctAnswer: "A",
    explanation:
      "1989-ൽ കോട്ടയം മുനിസിപ്പാലിറ്റി ഇന്ത്യയിലെ ആദ്യത്തെ സമ്പൂർണ്ണ സാക്ഷരതാ നഗരമായി പ്രഖ്യാപിക്കപ്പെട്ടു.\nKottayam municipality became India's first 100% literate town in 1989, followed by Ernakulam as the first fully literate district in 1990.",
  },
  {
    id: "psc-bi-2",
    questionType: "mcq",
    marks: 1,
    question_ml:
      "താഴെ പറയുന്ന പ്രസ്താവനകൾ പരിശോധിക്കുക:\n(i) സാധുജന പരിപാലന സംഘം സ്ഥാപിച്ചത് അയ്യങ്കാളിയാണ്.\n(ii) 1907-ലാണ് ഇത് സ്ഥാപിതമായത്.\nശരിയായ ഉത്തരം തിരഞ്ഞെടുക്കുക:",
    question_en:
      "Examine the statements:\n(i) Ayyankali founded Sadhujana Paripalana Sangham.\n(ii) It was founded in 1907.\nSelect the correct answer:",
    options_ml: [
      "(i) മാത്രം ശരിയാണ്",
      "(ii) മാത്രം ശരിയാണ്",
      "(i)-ഉം (ii)-ഉം ശരിയാണ്",
      "രണ്ടും തെറ്റാണ്",
    ],
    options_en: [
      "(i) only is correct",
      "(ii) only is correct",
      "Both (i) and (ii) are correct",
      "Both are incorrect",
    ],
    answer: "C",
    explanation_ml:
      "1907-ൽ തിരുവനന്തപുരത്ത് വെങ്ങാനൂരിൽ അയ്യങ്കാളി സാധുജന പരിപാലന സംഘം സ്ഥാപിച്ചു.",
    explanation_en:
      "Mahatma Ayyankali founded Sadhujana Paripalana Sangham at Venganoor, Thiruvananthapuram in 1907.",
    question:
      "താഴെ പറയുന്ന പ്രസ്താവനകൾ പരിശോധിക്കുക:\n(i) സാധുജന പരിപാലന സംഘം സ്ഥാപിച്ചത് അയ്യങ്കാളിയാണ്.\n(ii) 1907-ലാണ് ഇത് സ്ഥാപിതമായത്.\nശരിയായ ഉത്തരം തിരഞ്ഞെടുക്കുക:\nExamine the statements:\n(i) Ayyankali founded Sadhujana Paripalana Sangham.\n(ii) It was founded in 1907.\nSelect the correct answer:",
    options: {
      A: "(i) മാത്രം ശരിയാണ്\n(i) only is correct",
      B: "(ii) മാത്രം ശരിയാണ്\n(ii) only is correct",
      C: "(i)-ഉം (ii)-ഉം ശരിയാണ്\nBoth (i) and (ii) are correct",
      D: "രണ്ടും തെറ്റാണ്\nBoth are incorrect",
    },
    correctAnswer: "C",
    explanation:
      "1907-ൽ തിരുവനന്തപുരത്ത് വെങ്ങാനൂരിൽ അയ്യങ്കാളി സാധുജന പരിപാലന സംഘം സ്ഥാപിച്ചു.\nMahatma Ayyankali founded Sadhujana Paripalana Sangham at Venganoor, Thiruvananthapuram in 1907.",
  },
  ...SAMPLE_PSC_MALAYALAM_QUESTIONS.slice(2, 5).map((q, idx) => ({
    ...q,
    id: `psc-bi-extra-${idx}`,
  })),
];

const SCERT_POOL_ML: QuestionItem[] = [
  {
    id: "scert-ml-1",
    questionType: "mcq",
    marks: 1,
    question:
      "പ്രകാശസംശ്ലേഷണത്തിന്റെ പ്രകാശഘട്ടം (Light Reaction) ഹരിതകണത്തിന്റെ ഏത് ഭാഗത്താണ് നടക്കുന്നത്?",
    options: {
      A: "സ്ട്രോമ (Stroma)",
      B: "ഗ്രാന (Grana)",
      C: "കോശഭിത്തി (Cell Wall)",
      D: "മൈറ്റോകോൺഡ്രിയ (Mitochondria)",
    },
    correctAnswer: "B",
    explanation:
      "SCERT Class 10 ജീവശാസ്ത്രം: പ്രകാശഘട്ടം ഹരിതകണത്തിലെ ഗ്രാനയിലും (Grana) ഇരുണ്ടഘട്ടം (Calvin Cycle) സ്ട്രോമയിലുമാണ് (Stroma) നടക്കുന്നത്.",
  },
  {
    id: "scert-ml-2",
    questionType: "mcq",
    marks: 1,
    question:
      "ഓമിന്റെ നിയമം (Ohm's Law) അനുസരിച്ച് താപനില സ്ഥിരമായിരിക്കുമ്പോൾ ചാലകത്തിലൂടെയുള്ള കറന്റ് (I) ഏതിന് നേർ അനുപാതത്തിലാണ്?",
    options: {
      A: "പ്രതിരോധം (Resistance)",
      B: "പൊട്ടൻഷ്യൽ വ്യത്യാസം (Potential Difference, V)",
      C: "ചാലകത്തിന്റെ നീളം",
      D: "സാന്ദ്രത",
    },
    correctAnswer: "B",
    explanation:
      "V = I × R. താപനില സ്ഥിരമായിരിക്കുമ്പോൾ ഒരു ചാലകത്തിലൂടെ ഒഴുകുന്ന വൈദ്യുത പ്രവാഹം അതിന്റെ രണ്ടറ്റങ്ങളിലുമുള്ള പൊട്ടൻഷ്യൽ വ്യത്യാസത്തിന് നേർ അനുപാതത്തിലായിരിക്കും.",
  },
  {
    id: "scert-ml-3",
    questionType: "short",
    marks: 2,
    question:
      "ഹരിതഗൃഹ പ്രഭാവം (Greenhouse Effect) എന്നാൽ എന്ത്? ഇതിന് കാരണമാകുന്ന രണ്ട് പ്രധാന വാതകങ്ങളുടെ പേരെഴുതുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "ഭൂമിയുടെ അന്തരീക്ഷത്തിലെ ചില വാതകങ്ങൾ ഭൂമിയിൽ നിന്ന് തിരികെ പോകുന്ന താപവികിരണങ്ങളെ (Infrared rays) ആഗിരണം ചെയ്ത് ഭൂമിയെ ചൂടുപിടിപ്പിക്കുന്ന പ്രതിഭാസമാണ് ഹരിതഗൃഹ പ്രഭാവം. പ്രധാന വാതകങ്ങൾ: കാർബൺ ഡൈ ഓക്സൈഡ് (CO₂), മീഥെയ്ൻ (CH₄).",
    explanation:
      "SCERT Marking Scheme (2 Marks): കൃത്യമായ നിർവചനം (1 mark) + രണ്ട് ഹരിതഗൃഹ വാതകങ്ങൾ (½ + ½ = 1 mark).",
  },
  {
    id: "scert-ml-4",
    questionType: "short",
    marks: 3,
    question:
      "ഇന്ത്യൻ സ്വാതന്ത്ര്യ സമരത്തിൽ നിസ്സഹകരണ പ്രസ്ഥാനം (Non-Cooperation Movement) ചെലുത്തിയ സ്വാധീനം വ്യക്തമാക്കുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "1920-ൽ മഹാത്മാഗാന്ധിയുടെ നേതൃത്വത്തിൽ ആരംഭിച്ചു. വിദേശവസ്ത്ര ബഹിഷ്കരണം, സർക്കാർ വിദ്യാലയങ്ങളും കോടതികളും ഉപേക്ഷിക്കൽ, ഖാദിയുടെയും ദേശീയ വിദ്യാഭ്യാസ സ്ഥാപനങ്ങളുടെയും പ്രോത്സാഹനം എന്നിവ പ്രധാന ഫലങ്ങളായിരുന്നു.",
    explanation:
      "SCERT Social Science Rubric (3 Marks): വർഷവും നേതൃത്വവും (1 mark), ബഹിഷ്കരണ പരിപാടികൾ (1 mark), നിർമ്മാണാത്മക പ്രവർത്തനങ്ങൾ (1 mark).",
  },
  {
    id: "scert-ml-5",
    questionType: "essay",
    marks: 5,
    question:
      "കേരളത്തിലെ നവോത്ഥാന നായകരുടെ ഇടപെടലുകൾ സമൂഹത്തിലെ അസമത്വങ്ങൾ ഇല്ലാതാക്കുന്നതിൽ എത്രത്തോളം പങ്കുവഹിച്ചു? ശ്രീനാരായണ ഗുരു, അയ്യങ്കാളി എന്നിവരുടെ സംഭാവനകൾ മുൻനിർത്തി ഉപന്യസിക്കുക.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "ആമുഖം: 19-20 നൂറ്റാണ്ടുകളിലെ കേരളീയ സമൂഹം • ശ്രീനാരായണ ഗുരു: അരുവിപ്പുറം പ്രതിഷ്ഠ (1888), SNDP യോഗം (1903), 'ഒരു ജാതി ഒരു മതം ഒരു ദൈവം മനുഷ്യന്' • അയ്യങ്കാളി: വില്ലുവണ്ടി സമരം (1893), സാധുജന പരിപാലന സംഘം (1907), കല്ലുമാല സമരം • ഉപസംഹാരം: ആധുനിക കേരളത്തിന്റെ അടിത്തറ.",
    explanation:
      "SCERT Essay Rubric (5 Marks): ആമുഖം (1 mark), ശ്രീനാരായണ ഗുരുവിന്റെ സംഭാവനകൾ (1.5 marks), അയ്യങ്കാളിയുടെ സംഭാവനകൾ (1.5 marks), ഉപസംഹാരം (1 mark).",
  },
];

const SCERT_POOL_EN: QuestionItem[] = [
  {
    id: "scert-en-1",
    questionType: "mcq",
    marks: 1,
    question:
      "In which part of the chloroplast does the light reaction of photosynthesis take place?",
    options: {
      A: "Stroma",
      B: "Grana",
      C: "Cytoplasm",
      D: "Nucleolus",
    },
    correctAnswer: "B",
    explanation:
      "SCERT Biology: The light-dependent phase takes place in the grana (thylakoids), whereas the Calvin cycle (dark phase) occurs in the stroma.",
  },
  {
    id: "scert-en-2",
    questionType: "mcq",
    marks: 1,
    question:
      "According to Ohm's Law, at constant temperature, the current flowing through a conductor is directly proportional to:",
    options: {
      A: "Resistance across its ends",
      B: "Potential difference across its ends",
      C: "Area of cross-section only",
      D: "Specific heat capacity",
    },
    correctAnswer: "B",
    explanation:
      "V = I × R. At constant temperature, I ∝ V across the ends of a metallic conductor.",
  },
  {
    id: "scert-en-3",
    questionType: "short",
    marks: 2,
    question:
      "Define the Greenhouse Effect and name any two major greenhouse gases.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "The warming of Earth's surface and lower atmosphere due to trapping of outgoing infrared radiation by atmospheric gases is called the Greenhouse Effect. Major gases: Carbon dioxide (CO₂) and Methane (CH₄).",
    explanation:
      "SCERT Marking Scheme (2 Marks): Definition (1 mark) + Two gases (1 mark).",
  },
  {
    id: "scert-en-4",
    questionType: "short",
    marks: 3,
    question:
      "Explain any three key programmes of the Non-Cooperation Movement (1920) led by Mahatma Gandhi.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "1. Boycott of foreign cloth and promotion of Khadi. 2. Boycott of government schools, colleges, and law courts. 3. Surrender of British titles and establishment of national educational institutions.",
    explanation:
      "SCERT Social Science Rubric (3 Marks): 1 mark for each valid point clearly explained.",
  },
  {
    id: "scert-en-5",
    questionType: "essay",
    marks: 5,
    question:
      "Evaluate the contributions of Sree Narayana Guru and Mahatma Ayyankali in eradicating social inequalities in Kerala.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer:
      "Introduction on social evils in 19th-century Kerala -> Sree Narayana Guru (Aruvippuram consecration 1888, SNDP Yogam 1903, message of 'One Caste, One Religion, One God') -> Ayyankali (Villuvandi strike 1893, Sadhujana Paripalana Sangham 1907, Kallumala agitation) -> Conclusion on modern Kerala.",
    explanation:
      "SCERT Essay Rubric (5 Marks): Introduction (1), Guru's reforms (1.5), Ayyankali's struggles (1.5), Conclusion (1).",
  },
];

const KEAM_POOL: QuestionItem[] = [
  {
    id: "keam-1",
    questionType: "mcq",
    marks: 4,
    question:
      "A particle starts from rest with uniform acceleration of 4 m/s². What is the distance travelled by it in the 3rd second?",
    options: { A: "8 m", B: "10 m", C: "12 m", D: "18 m" },
    correctAnswer: "B",
    explanation:
      "Distance in nth second: Sₙ = u + (a/2)(2n - 1) = 0 + (4/2)(6 - 1) = 2 × 5 = 10 m.",
  },
  {
    id: "keam-2",
    questionType: "mcq",
    marks: 4,
    question:
      "Which of the following compounds exhibits geometrical (cis-trans) isomerism?",
    options: {
      A: "Propene",
      B: "But-2-ene",
      C: "But-1-ene",
      D: "2-Methylpropene",
    },
    correctAnswer: "B",
    explanation:
      "In But-2-ene (CH₃-CH=CH-CH₃), each doubly bonded carbon carries two different groups (-H and -CH₃), enabling cis and trans isomers.",
  },
  {
    id: "keam-3",
    questionType: "mcq",
    marks: 4,
    question:
      "If the roots of x² - 5x + k = 0 differ by 1, what is the value of k?",
    options: { A: "4", B: "6", C: "8", D: "12" },
    correctAnswer: "B",
    explanation:
      "Let roots be α and β. α + β = 5 and α - β = 1 => α = 3, β = 2. Therefore k = αβ = 6.",
  },
  {
    id: "keam-4",
    questionType: "mcq",
    marks: 4,
    question:
      "The dimensional formula of Planck's constant (h) is identical to that of:",
    options: {
      A: "Linear momentum",
      B: "Angular momentum",
      C: "Torque",
      D: "Power",
    },
    correctAnswer: "B",
    explanation:
      "h = E / ν has dimensions [ML²T⁻¹], which matches Angular momentum L = r × p = [ML²T⁻¹].",
  },
];

const CENTRAL_GOVT_POOL: QuestionItem[] = [
  {
    id: "cg-1",
    questionType: "mcq",
    marks: 2,
    question:
      "Which Constitutional Amendment lowered the voting age in India from 21 years to 18 years?",
    options: {
      A: "42nd Amendment Act, 1976",
      B: "44th Amendment Act, 1978",
      C: "61st Amendment Act, 1988",
      D: "73rd Amendment Act, 1992",
    },
    correctAnswer: "C",
    explanation:
      "The 61st Constitutional Amendment Act (1988, effective 1989) amended Article 326 to lower the voting age from 21 to 18 years.",
  },
  {
    id: "cg-2",
    questionType: "mcq",
    marks: 2,
    question:
      "A train 150 m long passes a pole in 15 seconds. What is the speed of the train in km/hr?",
    options: { A: "30 km/hr", B: "36 km/hr", C: "42 km/hr", D: "45 km/hr" },
    correctAnswer: "B",
    explanation:
      "Speed = 150 / 15 = 10 m/s. Converting to km/hr: 10 × (18/5) = 36 km/hr.",
  },
  {
    id: "cg-3",
    questionType: "mcq",
    marks: 2,
    question:
      "Which instrument is used by the Reserve Bank of India (RBI) to absorb excess liquidity from commercial banks against government securities?",
    options: {
      A: "Repo Rate",
      B: "Reverse Repo Rate / SDF",
      C: "Bank Rate",
      D: "Statutory Liquidity Ratio",
    },
    correctAnswer: "B",
    explanation:
      "Reverse Repo / Standing Deposit Facility (SDF) allows RBI to absorb surplus liquidity from banks.",
  },
  {
    id: "cg-4",
    questionType: "mcq",
    marks: 2,
    question:
      "What is the chemical name of Washing Soda used in softening hard water?",
    options: {
      A: "Sodium bicarbonate",
      B: "Sodium carbonate decahydrate",
      C: "Calcium hypochlorite",
      D: "Sodium hydroxide",
    },
    correctAnswer: "B",
    explanation:
      "Washing soda is Sodium carbonate decahydrate (Na₂CO₃·10H₂O), commonly asked in SSC & RRB General Science.",
  },
];

const TAMIL_TNPSC_POOL: QuestionItem[] = [
  {
    id: "tn-1",
    questionType: "mcq",
    marks: 1.5,
    question:
      "கீழ்க்கண்ட கூற்றுகளை ஆராய்க:\n(i) திருக்குறள் 133 அதிகாரங்களைக் கொண்டுள்ளது.\n(ii) அறத்துப்பால், பொருட்பால், இன்பத்துப்பால் என மூன்று பிரிவுகளைக் கொண்டுள்ளது.\nசரியான விடையைத் தேர்ந்தெடுக்கவும்:",
    options: {
      A: "(i) மட்டும் சரி",
      B: "(ii) மட்டும் சரி",
      C: "(i) மற்றும் (ii) இரண்டும் சரி",
      D: "இரண்டும் தவறு",
    },
    correctAnswer: "C",
    explanation:
      "திருக்குறள் 133 அதிகாரங்களையும் (1330 குறள்கள்) அறம், பொருள், இன்பம் என்ற மூன்று பால்களையும் கொண்டுள்ளது.",
  },
  {
    id: "tn-2",
    questionType: "mcq",
    marks: 1.5,
    question:
      "தமிழ்நாட்டில் சுயமரியாதை இயக்கத்தை (Self-Respect Movement) 1925-ஆம் ஆண்டு தொடங்கியவர் யார்?",
    options: {
      A: "சி.என். அண்ணாதுரை",
      B: "தந்தை பெரியார் (ஈ.வெ. ராமசாமி)",
      C: "காமராஜர்",
      D: "ம.பொ. சிவஞானம்",
    },
    correctAnswer: "B",
    explanation:
      "1925-ஆம் ஆண்டு தந்தை பெரியார் ஈ.வெ. ராமசாமி சுயமரியாதை இயக்கத்தைத் தொடங்கினார் (TNPSC Unit 8).",
  },
  {
    id: "tn-3",
    questionType: "mcq",
    marks: 1.5,
    question:
      "இந்திய அரசியலமைப்பின் எந்தப் பிரிவு (Article) தீண்டாமை ஒழிப்பைப் பற்றி கூறுகிறது?",
    options: {
      A: "பிரிவு 14",
      B: "பிரிவு 17",
      C: "பிரிவு 21",
      D: "பிரிவு 32",
    },
    correctAnswer: "B",
    explanation:
      "இந்திய அரசியலமைப்பு சட்டப் பிரிவு 17 தீண்டாமையை ஒழிக்கிறது (Abolition of Untouchability).",
  },
  {
    id: "tn-4",
    questionType: "mcq",
    marks: 1.5,
    question:
      "சமச்சீர் கல்வி அறிவியல்: மனித இரத்தத்தின் சராசரி pH மதிப்பு என்ன?",
    options: { A: "6.4", B: "7.0", C: "7.4", D: "8.2" },
    correctAnswer: "C",
    explanation:
      "மனித இரத்தம் சற்று காரத்தன்மை கொண்டது; அதன் சராசரி pH மதிப்பு 7.35 முதல் 7.45 வரை (7.4) இருக்கும்.",
  },
];

const FILL_BLANK_POOL_ML: QuestionItem[] = [
  {
    id: "fb-ml-1",
    questionType: "fill_blank",
    marks: 1,
    question:
      "1888-ൽ അരുവിപ്പുറം ശിവപ്രതിഷ്ഠ നടത്തിയ നവോത്ഥാന നായകൻ ________ ആണ്.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "ശ്രീനാരായണ ഗുരു",
    explanation:
      "Fill in the Blank (1 Mark): ശ്രീനാരായണ ഗുരു (1888-ലെ അരുവിപ്പുറം പ്രതിഷ്ഠ).",
  },
  {
    id: "fb-ml-2",
    questionType: "fill_blank",
    marks: 1,
    question:
      "ഹരിതകണത്തിലെ ________ എന്ന ഭാഗത്തുവെച്ചാണ് പ്രകാശസംശ്ലേഷണത്തിന്റെ പ്രകാശഘട്ടം (Light Reaction) നടക്കുന്നത്.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "ഗ്രാന (Grana)",
    explanation:
      "Fill in the Blank (1 Mark): പ്രകാശഘട്ടം ഗ്രാനയിലും അന്ധകാരഘട്ടം സ്ട്രോമയിലും നടക്കുന്നു.",
  },
];

const FILL_BLANK_POOL_EN: QuestionItem[] = [
  {
    id: "fb-en-1",
    questionType: "fill_blank",
    marks: 1,
    question:
      "The SI unit of electrical resistance is ________, and it is represented by the symbol Ω.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "Ohm",
    explanation:
      "Fill in the Blank (1 Mark): Resistance R = V / I is measured in Ohm (Ω).",
  },
  {
    id: "fb-en-2",
    questionType: "fill_blank",
    marks: 1,
    question:
      "Article ________ of the Indian Constitution empowers the Supreme Court to issue writs for enforcing Fundamental Rights.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "32",
    explanation:
      "Fill in the Blank (1 Mark): Article 32 guarantees Constitutional Remedies.",
  },
  {
    id: "fb-en-3",
    questionType: "fill_blank",
    marks: 1,
    question:
      "The powerhouse of a eukaryotic cell responsible for ATP synthesis via cellular respiration is the ________.",
    options: { A: "", B: "", C: "", D: "" },
    correctAnswer: "Mitochondria",
    explanation:
      "Fill in the Blank (1 Mark): Mitochondria produce cellular energy in the form of ATP.",
  },
];

export function buildFallbackQuestions({
  language,
  pattern,
  courseId,
  count,
  topicText,
  formats,
  marksPerType,
  totalMarks,
}: {
  language: ExamLanguage;
  pattern: ExamPattern;
  courseId?: string;
  count: number;
  topicText?: string;
  formats?: QuestionType[];
  marksPerType?: Partial<Record<QuestionType, number>>;
  totalMarks?: number;
}): QuestionItem[] {
  const preset = getExamPresetById(courseId);
  let basePool: QuestionItem[];

  if (preset.id === "scert-keam" || preset.categoryId === "entrance") {
    basePool = KEAM_POOL;
  } else if (
    preset.categoryId === "national-exams" ||
    pattern === "Central Govt"
  ) {
    basePool = CENTRAL_GOVT_POOL;
  } else if (language === "Tamil" || preset.categoryId === "tamil-nadu") {
    basePool = TAMIL_TNPSC_POOL;
  } else if (
    preset.questionMode === "mixed" ||
    pattern === "Kerala SCERT" ||
    pattern === "SCERT / School" ||
    pattern === "School Tuition" ||
    pattern === "CBSE / ICSE"
  ) {
    basePool = language === "English" ? SCERT_POOL_EN : SCERT_POOL_ML;
  } else {
    if (language === "English") basePool = ENGLISH_PSC_POOL;
    else if (language === "Bilingual") basePool = BILINGUAL_PSC_POOL;
    else basePool = SAMPLE_PSC_MALAYALAM_QUESTIONS;
  }

  const activeFormats: QuestionType[] =
    formats && formats.length > 0 ? formats : preset.defaultFormats;

  const isRegionalMl = language === "Malayalam" || language === "Bilingual";
  const fbPool = isRegionalMl ? FILL_BLANK_POOL_ML : FILL_BLANK_POOL_EN;
  const scertTypedPool = isRegionalMl ? SCERT_POOL_ML : SCERT_POOL_EN;

  const poolByType: Record<QuestionType, QuestionItem[]> = {
    mcq: basePool.filter((q) => (q.questionType || "mcq") === "mcq"),
    fill_blank: fbPool,
    short: scertTypedPool.filter((q) => q.questionType === "short"),
    essay: scertTypedPool.filter((q) => q.questionType === "essay"),
  };

  if (poolByType.mcq.length === 0) {
    poolByType.mcq = ENGLISH_PSC_POOL;
  }

  const defaultMark = (t: QuestionType): number => {
    const custom = marksPerType?.[t];
    if (typeof custom === "number" && custom > 0) return custom;
    if (t === "essay") return 5;
    if (t === "short") return 2;
    if (t === "fill_blank") return 1;
    return preset.positiveMark || 1;
  };

  const trimmedTopic = topicText?.trim();
  const topicSnippet = trimmedTopic
    ? trimmedTopic.split(/\s+/).slice(0, 6).join(" ")
    : "";

  const result: QuestionItem[] = [];
  for (let i = 0; i < count; i++) {
    const qType = activeFormats[i % activeFormats.length];
    const typePool = poolByType[qType] || poolByType.mcq;
    const typeCycle = Math.floor(i / activeFormats.length);
    const template = typePool[typeCycle % typePool.length];
    const fullCycle = Math.floor(typeCycle / typePool.length);

    const questionText =
      fullCycle > 0 && topicSnippet
        ? `[${topicSnippet} — Set ${fullCycle + 1}] ${template.question}`
        : template.question;

    result.push({
      ...template,
      id: `gen-${Date.now()}-${i + 1}`,
      questionType: qType,
      marks: defaultMark(qType),
      question: questionText,
      options: { ...template.options },
    });
  }

  // If the teacher requested a specific target totalMarks on single-format or adjusted mix,
  // normalize per-question marks smoothly when all questions share one format, or top up the last item.
  if (typeof totalMarks === "number" && totalMarks > 0 && result.length > 0) {
    const currentSum = result.reduce((s, q) => s + (q.marks || 1), 0);
    if (Math.abs(currentSum - totalMarks) >= 0.01) {
      if (activeFormats.length === 1) {
        const evenMark = Number((totalMarks / result.length).toFixed(2));
        for (const item of result) {
          item.marks = evenMark;
        }
      } else {
        const diff = Number((totalMarks - currentSum).toFixed(2));
        const last = result[result.length - 1];
        if ((last.marks || 1) + diff >= 1) {
          last.marks = Number(((last.marks || 1) + diff).toFixed(2));
        }
      }
    }
  }

  return result;
}
