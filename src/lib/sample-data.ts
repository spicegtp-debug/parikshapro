import {
  Institute,
  InstituteBranding,
  Paper,
  QuestionItem,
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
