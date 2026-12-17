"use client";

import React from "react";
import AppShell from "@/components/AppShell";
import QuizRunner from "@/components/QuizRunner";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

export default function QuizPage() {
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].quiz;

  return (
    <AppShell pageTitle={t.onlineMockTest}>
      <QuizRunner />
    </AppShell>
  );
}
