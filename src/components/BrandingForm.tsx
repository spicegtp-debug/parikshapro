"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  ImagePlus,
  Mail,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { DEFAULT_BRANDING } from "@/lib/sample-data";
import { toInstituteTitleCase } from "@/lib/format";
import { syncInstituteToFirestore } from "@/lib/firestore-service";
import { getBranding, saveBranding } from "@/lib/storage";
import { InstituteBranding } from "@/types/pariksha";

interface BrandingFormProps {
  onSaved?: () => void;
  compact?: boolean;
}

function resizeLogoToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxDim = 280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/png", 0.92));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => reject(new Error("Could not read logo file."));
    reader.readAsDataURL(file);
  });
}

export default function BrandingForm({
  onSaved,
  compact = false,
}: BrandingFormProps) {
  const [form, setForm] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setForm(getBranding());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError("");
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please select a valid PNG, JPG, or WebP image file.");
      return;
    }
    try {
      const base64 = await resizeLogoToBase64(file);
      setForm((prev) => ({ ...prev, logoBase64: base64 }));
    } catch {
      setUploadError("Unable to process that image. Please try another file.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveBranding(form);
    void syncInstituteToFirestore(form);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2600);
    if (onSaved) onSaved();
  };

  const handleReset = () => {
    setForm(DEFAULT_BRANDING);
    saveBranding(DEFAULT_BRANDING);
    void syncInstituteToFirestore(DEFAULT_BRANDING);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div
        className={`grid gap-6 ${
          compact ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12"
        }`}
      >
        <div className={compact ? "space-y-4" : "lg:col-span-7 space-y-5"}>
          {/* White-Label Toggle Card */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-[#F59E0B]/15 p-2 text-[#B45309]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  White-Label Mode
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Display your coaching center&apos;s logo &amp; name
                  prominently on printed A4 papers and student quizzes, with a
                  subtle &ldquo;Powered by ParikshaPro&rdquo; footer.
                </p>
              </div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center shrink-0">
              <input
                type="checkbox"
                checked={form.whiteLabelMode}
                onChange={(e) =>
                  setForm((p) => ({ ...p, whiteLabelMode: e.target.checked }))
                }
                className="peer sr-only"
              />
              <div className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-[#2563EB] after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5" />
            </label>
          </div>

          {/* Logo Upload */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Institute Logo (Saved in Browser)
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
                {form.logoBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.logoBase64}
                    alt="Institute Logo Preview"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Building2 className="h-8 w-8 text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-[200px] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800">
                    <ImagePlus className="h-4 w-4 text-[#F59E0B]" />
                    <span>
                      {form.logoBase64 ? "Change Logo" : "Upload Institute Logo"}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoChange}
                      className="hidden"
                    />
                  </label>
                  {form.logoBase64 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({ ...p, logoBase64: "" }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  PNG or JPG recommended. Automatically resized &amp; stored as
                  base64 in localStorage.
                </p>
                {uploadError && (
                  <p className="text-xs font-medium text-red-600">
                    {uploadError}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Institute Info Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Institute Name
              </label>
              <input
                type="text"
                required
                value={form.instituteName}
                onChange={(e) =>
                  setForm((p) => ({ ...p, instituteName: e.target.value }))
                }
                placeholder="e.g., Kannur PSC Academy"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sub-title / Branch Address
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, subtitle: e.target.value }))
                }
                placeholder="e.g., Bank Road, Kannur - 670001 • RankMaker Division"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Registered Email (Account &amp; Trial ID)
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  value={form.email || ""}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="director@kannurpsc.in"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone Number
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="+91 98470 12345"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Default Exam Title
              </label>
              <input
                type="text"
                value={form.examTitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, examTitle: e.target.value }))
                }
                placeholder="Kerala PSC LDC Special Mock Exam"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Duration (Minutes)
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={form.durationMinutes}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      durationMinutes: Math.max(1, Number(e.target.value) || 15),
                    }))
                  }
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Maximum Marks
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={form.maxMarks}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    maxMarks: Math.max(1, Number(e.target.value) || 100),
                  }))
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
          </div>
        </div>

        {/* Live Header Preview */}
        <div className={compact ? "" : "lg:col-span-5"}>
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Live Exam Header Preview
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  form.whiteLabelMode
                    ? "bg-amber-100 text-amber-800"
                    : "bg-blue-100 text-[#2563EB]"
                }`}
              >
                {form.whiteLabelMode ? "White-Label Active" : "Co-Branded"}
              </span>
            </div>

            <div className="rounded-xl border-2 border-[#0F172A] bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white flex items-center justify-center">
                  {form.whiteLabelMode && form.logoBase64 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.logoBase64}
                      alt="Institute Logo"
                      className="h-full w-full object-contain"
                    />
                  ) : form.whiteLabelMode ? (
                    <Building2 className="h-6 w-6 text-[#0F172A]" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src="/parikshapro-logo.jpg"
                      alt="ParikshaPro"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-center">
                  <h4 className="text-base font-bold tracking-tight text-[#0F172A] break-words">
                    {toInstituteTitleCase(
                      form.instituteName || "Your Coaching Institute"
                    )}
                  </h4>
                  <p className="text-[11px] text-slate-600 break-words">
                    {form.subtitle || "Address / Sub-title"}
                  </p>
                  {form.phone && (
                    <p className="text-[10px] font-medium text-slate-500">
                      Ph: {form.phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-2.5 text-center">
                <p className="text-xs font-bold text-[#2563EB]">
                  {form.examTitle || "Model Examination"}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-md bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                <span>Time: {form.durationMinutes} Mins</span>
                <span>Max Marks: {form.maxMarks}</span>
              </div>

              <div className="mt-3 flex items-center justify-center gap-1.5 border-t border-dashed border-slate-200 pt-2 text-[10px] text-slate-400">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/parikshapro-logo.jpg"
                  alt="ParikshaPro"
                  className="h-3.5 w-3.5 rounded-sm object-cover opacity-75"
                />
                <span>Powered by ParikshaPro</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Sample Institute
        </button>

        <div className="flex items-center gap-3">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
              Branding saved!
            </span>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Save className="h-4 w-4" />
            Save Institute Branding
          </button>
        </div>
      </div>
    </form>
  );
}
