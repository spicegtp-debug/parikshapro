"use client";

import { useEffect, useState } from "react";

export type UiLocale = "en" | "ml";

const UI_LOCALE_KEY = "parikshapro_ui_lang_v1";
const UI_LOCALE_EVENT = "parikshapro-ui-lang-updated";

export function getUiLocale(): UiLocale {
  if (typeof window === "undefined") return "en";
  try {
    const val = window.localStorage.getItem(UI_LOCALE_KEY);
    return val === "ml" ? "ml" : "en";
  } catch {
    return "en";
  }
}

export function saveUiLocale(locale: UiLocale): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(UI_LOCALE_KEY, locale);
    window.dispatchEvent(new CustomEvent(UI_LOCALE_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useUiLocale(): [UiLocale, (next: UiLocale) => void] {
  const [locale, setLocale] = useState<UiLocale>("en");

  useEffect(() => {
    const sync = () => setLocale(getUiLocale());
    const raf = requestAnimationFrame(sync);
    window.addEventListener(UI_LOCALE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener(UI_LOCALE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const updateLocale = (next: UiLocale) => {
    setLocale(next);
    saveUiLocale(next);
  };

  return [locale, updateLocale];
}

export const UI_STRINGS = {
  en: {
    nav: {
      overview: "Overview",
      createPaper: "Create Paper",
      knowledgeVault: "Knowledge Vault",
      questionPapers: "Question Papers",
      mockTests: "Mock Tests",
      omrSheets: "OMR Sheets",
      omrScan: "OMR Scanner",
      results: "Results",
      controlTower: "Control Tower",
      branding: "Branding",
      admin: "Admin",
      newPaper: "New Paper",
      whiteLabelActive: "White-Label On",
      standardMode: "Standard Mode",
      editBrand: "Edit",
    },
    home: {
      title: "Overview",
      subtitle: "Manage question papers, institute branding, and timed mock tests.",
      newPaperBtn: "New Paper",
      customizeBrand: "Institute Branding",
      kpiSavedPapers: "Saved Papers",
      kpiSavedPapersSub: "Stored in workspace",
      kpiTotalQuestions: "Total Questions",
      kpiTotalQuestionsSub: "Across all saved papers",
      kpiMockTests: "Mock Tests",
      kpiMockTestsSub: "Recorded student attempts",
      recentPapersTitle: "Question Papers",
      recentPapersSub: "Select a paper to edit, print A4/OMR, or launch as a student quiz.",
      colTitle: "Paper Title",
      colPreset: "Exam Preset",
      colLanguage: "Language",
      colQuestions: "Questions",
      colActions: "Actions",
      openA4Paper: "Open A4 Paper",
      launchQuiz: "Launch Quiz",
      duplicate: "Duplicate",
      sampleSectionTitle: "Sample Paper Preview — Kerala PSC (Malayalam)",
      hideAnswers: "Hide Answer Key",
      showAnswers: "Show Answer Key",
    },
    settings: {
      title: "Branding",
      subtitle:
        "Configure your institute logo, header metadata, and white-label settings for A4 prints and student quizzes.",
      previewPaper: "Open A4 Paper",
      previewQuiz: "Open Mock Test",
      uiLangTitle: "Interface Display Language",
      uiLangDesc:
        "Switch workspace navigation, dashboard controls, and student quiz UI between English and Malayalam. Paper generation language stays independent.",
    },
    quiz: {
      onlineMockTest: "Mock Test",
      shareWhatsApp: "Share on WhatsApp",
      viewA4Paper: "View A4 Paper",
      registrationTitle: "Candidate Registration",
      registrationDesc:
        "Enter your name and mobile number to begin the timed assessment and record your score.",
      questions: "Questions",
      duration: "Duration",
      marking: "Marking",
      studentNameLabel: "Student Full Name",
      studentNamePlaceholder: "e.g., Rahul Krishnan",
      registerNumberLabel: "Register Number",
      registerNumberPlaceholder: "e.g., KNR-2026-041",
      mobileLabel: "Phone Number (Optional)",
      mobilePlaceholder: "e.g., 9847012345",
      startTestBtn: "Start Mock Test",
      rankList: "Leaderboard",
      reset: "Reset",
      questionOf: "Question",
      of: "of",
      answered: "Answered",
      timeLeft: "Time Left",
      prev: "Prev",
      clear: "Clear",
      next: "Next",
      submitTest: "Submit Test",
      scorecardBadge: "Assessment Result",
      completedIn: "Completed in",
      netScore: "Net Score",
      correct: "Correct",
      wrong: "Wrong",
      skipped: "Skipped",
      attemptAgain: "Attempt Again",
      generateAnother: "Create New Paper",
      updatedLeaderboard: "Leaderboard",
      you: "(You)",
      detailedSolutions: "Answer Key & Explanations",
      explanation: "Explanation",
    },
  },
  ml: {
    nav: {
      overview: "അവലോകനം",
      createPaper: "പേപ്പർ നിർമ്മാണം",
      knowledgeVault: "നോളജ് വോൾട്ട്",
      questionPapers: "ചോദ്യപേപ്പറുകൾ",
      mockTests: "മോക്ക് ടെസ്റ്റുകൾ",
      omrSheets: "OMR ഷീറ്റുകൾ",
      omrScan: "OMR സ്കാനർ",
      results: "ഫലങ്ങൾ",
      controlTower: "കൺട്രോൾ ടവർ",
      branding: "ബ്രാൻഡിംഗ്",
      admin: "അഡ്മിൻ",
      newPaper: "പുതിയ പേപ്പർ",
      whiteLabelActive: "വൈറ്റ്-ലേബൽ സജീവം",
      standardMode: "സാധാരണ മോഡ്",
      editBrand: "മാറ്റുക",
    },
    home: {
      title: "അവലോകനം",
      subtitle: "ചോദ്യപേപ്പറുകളും സ്ഥാപനത്തിന്റെ ബ്രാൻഡിംഗും മോക്ക് ടെസ്റ്റുകളും കൈകാര്യം ചെയ്യുക.",
      newPaperBtn: "പുതിയ പേപ്പർ",
      customizeBrand: "ബ്രാൻഡിംഗ്",
      kpiSavedPapers: "സേവ് ചെയ്ത പേപ്പറുകൾ",
      kpiSavedPapersSub: "വർക്ക്‌സ്‌പേസിൽ ലഭ്യമായവ",
      kpiTotalQuestions: "ആകെ ചോദ്യങ്ങൾ",
      kpiTotalQuestionsSub: "സേവ് ചെയ്ത പേപ്പറുകളിലായി",
      kpiMockTests: "മോക്ക് ടെസ്റ്റുകൾ",
      kpiMockTestsSub: "രേഖപ്പെടുത്തിയ പരീക്ഷകൾ",
      recentPapersTitle: "ചോദ്യപേപ്പറുകൾ",
      recentPapersSub: "എഡിറ്റ് ചെയ്യാനും A4/OMR പ്രിന്റ് ചെയ്യാനും ക്വിസ് ആരംഭിക്കാനും പേപ്പർ തിരഞ്ഞെടുക്കുക.",
      colTitle: "പേപ്പർ പേര്",
      colPreset: "പരീക്ഷാ പാറ്റേൺ",
      colLanguage: "ഭാഷ",
      colQuestions: "ചോദ്യങ്ങൾ",
      colActions: "നടപടികൾ",
      openA4Paper: "A4 പേപ്പർ",
      launchQuiz: "ക്വിസ് ആരംഭിക്കുക",
      duplicate: "പകർത്തുക",
      sampleSectionTitle: "മാതൃകാ ചോദ്യപേപ്പർ — കേരള PSC (മലയാളം)",
      hideAnswers: "ഉത്തരങ്ങൾ മറയ്ക്കുക",
      showAnswers: "ഉത്തരസൂചിക കാണുക",
    },
    settings: {
      title: "ബ്രാൻഡിംഗ്",
      subtitle:
        "A4 പ്രിന്റുകൾക്കും ഓൺലൈൻ ക്വിസുകൾക്കുമായി സ്ഥാപനത്തിന്റെ ലോഗോയും ഹെഡർ വിവരങ്ങളും ക്രമീകരിക്കുക.",
      previewPaper: "A4 പേപ്പർ കാണുക",
      previewQuiz: "മോക്ക് ടെസ്റ്റ് കാണുക",
      uiLangTitle: "ആപ്പ് ഇന്റർഫേസ് ഭാഷ",
      uiLangDesc:
        "ഡാഷ്‌ബോർഡ്, മെനു, വിദ്യാർത്ഥി ക്വിസ് എന്നിവ ഇംഗ്ലീഷിലോ മലയാളത്തിലോ ഉപയോഗിക്കുക. ചോദ്യപേപ്പർ ഭാഷ ഇതിൽ നിന്ന് സ്വതന്ത്രമാണ്.",
    },
    quiz: {
      onlineMockTest: "മോക്ക് ടെസ്റ്റ്",
      shareWhatsApp: "WhatsApp-ൽ പങ്കിടുക",
      viewA4Paper: "A4 പേപ്പർ കാണുക",
      registrationTitle: "പരീക്ഷാർത്ഥി രജിസ്ട്രേഷൻ",
      registrationDesc:
        "ടൈമറോട് കൂടിയ പരീക്ഷ ആരംഭിക്കാനും സ്കോർ രേഖപ്പെടുത്താനും പേരും മൊബൈൽ നമ്പറും നൽകുക.",
      questions: "ചോദ്യങ്ങൾ",
      duration: "സമയം",
      marking: "മാർക്കിംഗ്",
      studentNameLabel: "വിദ്യാർത്ഥിയുടെ പൂർണ്ണ പേര്",
      studentNamePlaceholder: "ഉദാ: രാഹുൽ കൃഷ്ണൻ",
      registerNumberLabel: "രജിസ്റ്റർ നമ്പർ",
      registerNumberPlaceholder: "ഉദാ: KNR-2026-041",
      mobileLabel: "ഫോൺ നമ്പർ (നിർബന്ധമല്ല)",
      mobilePlaceholder: "ഉദാ: 9847012345",
      startTestBtn: "മോക്ക് ടെസ്റ്റ് ആരംഭിക്കുക",
      rankList: "റാങ്ക് ലിസ്റ്റ്",
      reset: "റീസെറ്റ്",
      questionOf: "ചോദ്യം",
      of: "/",
      answered: "ഉത്തരം നൽകിയവ",
      timeLeft: "ബാക്കി സമയം",
      prev: "മുമ്പത്തെ",
      clear: "മായ്ക്കുക",
      next: "അടുത്തത്",
      submitTest: "പരീക്ഷ സമർപ്പിക്കുക",
      scorecardBadge: "പരീക്ഷാ ഫലം",
      completedIn: "പൂർത്തിയാക്കിയ സമയം",
      netScore: "ആകെ സ്കോർ",
      correct: "ശരിയുത്തരം",
      wrong: "തെറ്റിയവ",
      skipped: "വിട്ടുകളഞ്ഞവ",
      attemptAgain: "വീണ്ടും ശ്രമിക്കുക",
      generateAnother: "പുതിയ പേപ്പർ നിർമ്മിക്കുക",
      updatedLeaderboard: "റാങ്ക് ലിസ്റ്റ്",
      you: "(നിങ്ങൾ)",
      detailedSolutions: "ഉത്തരസൂചികയും വിശദീകരണവും",
      explanation: "വിശദീകരണം",
    },
  },
} as const;
