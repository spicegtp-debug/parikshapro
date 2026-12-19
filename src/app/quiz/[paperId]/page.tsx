"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import Footer from "@/components/Footer";
import QuizRunner from "@/components/QuizRunner";

function SharedQuizContent() {
  const params = useParams<{ paperId: string }>();
  const rawId = params?.paperId;
  const paperId = rawId ? decodeURIComponent(rawId) : undefined;

  return <QuizRunner paperId={paperId} standaloneStudentView />;
}

export default function SharedQuizPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-slate-500 dark:text-slate-100">
              Loading Mock Test...
            </div>
          }
        >
          <SharedQuizContent />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
