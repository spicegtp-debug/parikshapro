"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  ImagePlus,
  Mail,
  Palette,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_BRAND_PRIMARY,
  extractDominantBrandColor,
  normalizeHexColor,
} from "@/lib/brand-color";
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
      const extractedColor = await extractDominantBrandColor(base64);
      setForm((prev) => ({
        ...prev,
        logoBase64: base64,
        brandColor: extractedColor,
      }));
    } catch {
      setUploadError("Unable to process that image. Please try another file.");
    }
  };

  const handleExtractFromCurrentLogo = async () => {
    if (!form.logoBase64) return;
    const extracted = await extractDominantBrandColor(form.logoBase64);
    setForm((prev) => ({ ...prev, brandColor: extracted }));
  };

  const resolvedBrandColor = normalizeHexColor(form.brandColor);
  const COLOR_SWATCHES = [
    "#0B132B",
    "#2563EB",
    "#1D4ED8",
    "#059669",
    "#B45309",
    "#9F1239",
    "#6D28D9",
  ];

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
          <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-950/30">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-[#F59E0B]/15 p-2 text-[#B45309] dark:text-[#F59E0B]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  White-Label Mode
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-100 mt-0.5">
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
              <div className="h-6 w-11 rounded-full bg-slate-300 dark:bg-slate-700 transition peer-checked:bg-[#2563EB] after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5" />
            </label>
          </div>

          {/* Logo Upload */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100 mb-3">
              Institute Logo (Saved in Browser)
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800">
                {form.logoBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.logoBase64}
                    alt="Institute Logo Preview"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Building2 className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                )}
              </div>
              <div className="flex-1 min-w-[200px] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600">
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-100">
                  PNG or JPG recommended. Automatically resized &amp; stored as
                  base64 in localStorage.
                </p>
                {uploadError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {uploadError}
                  </p>
                )}
              </div>
            </div>

            {/* Dynamic Primary Brand Color (Auto-extracted or Manual Fallback) */}
            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="brand-color-picker"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-white"
                >
                  <Palette className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
                  A4 PDF &amp; Header Primary Color
                </label>
                {form.logoBase64 && (
                  <button
                    type="button"
                    onClick={() => void handleExtractFromCurrentLogo()}
                    className="text-[11px] font-semibold text-[#2563EB] dark:text-sky-300 hover:underline"
                  >
                    Auto-extract from Logo
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <input
                    id="brand-color-picker"
                    type="color"
                    value={resolvedBrandColor}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        brandColor: e.target.value.toUpperCase(),
                      }))
                    }
                    className="h-10 w-12 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5 dark:border-slate-600 dark:bg-slate-800"
                    aria-label="Pick institute brand primary color"
                  />
                  <input
                    type="text"
                    value={form.brandColor || DEFAULT_BRAND_PRIMARY}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        brandColor: e.target.value.toUpperCase(),
                      }))
                    }
                    maxLength={7}
                    placeholder="#0B132B"
                    className="min-h-[40px] w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    aria-label="Brand color hex code"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, brandColor: hex }))}
                      title={`Use ${hex}`}
                      aria-label={`Select color ${hex}`}
                      className={`h-6 w-6 rounded-full border transition ${
                        resolvedBrandColor === hex
                          ? "scale-110 ring-2 ring-offset-1 ring-[#0F172A] dark:ring-white border-white"
                          : "border-slate-300 dark:border-slate-600 hover:scale-105"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-100">
                Automatically extracted when you upload a logo, or pick any
                manual color for A4 PDF headers, borders, and question badges.
              </p>
            </div>
          </div>

          {/* Institute Info Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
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
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Sub-title / Branch Address
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, subtitle: e.target.value }))
                }
                placeholder="e.g., Bank Road, Kannur - 670001 • RankMaker Division"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Registered Email (Account &amp; Trial ID)
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
                <input
                  type="email"
                  value={form.email || ""}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="director@kannurpsc.in"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Phone Number
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="+91 98470 12345"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Default Exam Title
              </label>
              <input
                type="text"
                value={form.examTitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, examTitle: e.target.value }))
                }
                placeholder="Kerala PSC LDC Special Mock Exam"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Duration (Minutes)
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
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
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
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
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Live Header Preview (kept white paper style) */}
        <div className={compact ? "" : "lg:col-span-5"}>
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-700 dark:bg-slate-800/70">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100">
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

            <div
              className="rounded-xl border-2 bg-white p-4 shadow-sm"
              style={
                {
                  "--brand-primary": resolvedBrandColor,
                  borderColor: "var(--brand-primary)",
                } as React.CSSProperties
              }
            >
              <div
                className="flex items-center gap-3 border-b pb-3"
                style={{ borderColor: "var(--brand-primary)" }}
              >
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
                <p
                  className="inline-block rounded px-2.5 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: "var(--brand-primary)" }}
                >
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Sample Institute
        </button>

        <div className="flex items-center gap-3">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Branding saved!
            </span>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
          >
            <Save className="h-4 w-4" />
            Save Institute Branding
          </button>
        </div>
      </div>
    </form>
  );
}
