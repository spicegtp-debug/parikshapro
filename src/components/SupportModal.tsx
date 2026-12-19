"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  LifeBuoy,
  Loader2,
  MessageCircle,
  Send,
  X,
} from "lucide-react";
import { submitAdminRequest } from "@/lib/admin-requests";
import { buildSupportWhatsAppUrl } from "@/lib/share";
import { getBranding } from "@/lib/storage";
import { useUiLocale } from "@/lib/ui-i18n";
import { AdminRequestType } from "@/types/schema";

interface SupportModalProps {
  open: boolean;
  onClose: () => void;
}

export default function SupportModal({ open, onClose }: SupportModalProps) {
  const [locale] = useUiLocale();
  const [reqType, setReqType] = useState<Extract<AdminRequestType, "support" | "complaint">>(
    "support"
  );
  const [instituteName, setInstituteName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const b = getBranding();
      setInstituteName(b.instituteName || "");
      setPhone(b.phone || "");
      setEmail(b.email || "");
      setError("");
      setSubmitted(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!instituteName.trim() || !phone.trim() || !message.trim()) {
      setError("Please enter institute name, phone number, and your message.");
      return;
    }

    setSubmitting(true);
    try {
      await submitAdminRequest({
        type: reqType,
        status: "open",
        instituteName,
        ownerEmail: email,
        phone,
        message,
      });
      setSubmitted(true);
      setMessage("");
    } catch {
      setError("Could not send support request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-4 dark:bg-black/75">
      <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <LifeBuoy className="h-4 w-4 text-[#2563EB] dark:text-sky-300" />
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Help &amp; Academy Support
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close support modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {submitted ? (
            <div className="space-y-4 py-3 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-300" />
              <div>
                <h4 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Request Sent to ParikshaPro Support
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
                  Our team has received your {reqType} ticket and will respond on
                  your WhatsApp ({phone}) shortly.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] w-full rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Request Category
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReqType("support")}
                    className={`min-h-[42px] rounded-md border px-3 py-2 text-xs font-semibold transition ${
                      reqType === "support"
                        ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-sky-400 dark:bg-[#2563EB]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    }`}
                  >
                    Help / Assistance
                  </button>
                  <button
                    type="button"
                    onClick={() => setReqType("complaint")}
                    className={`min-h-[42px] rounded-md border px-3 py-2 text-xs font-semibold transition ${
                      reqType === "complaint"
                        ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-sky-400 dark:bg-[#2563EB]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    }`}
                  >
                    Report Complaint
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-100">
                  Institute Name *
                </label>
                <input
                  type="text"
                  required
                  value={instituteName}
                  onChange={(e) => setInstituteName(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-100">
                    WhatsApp / Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98470 12345"
                    className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-100">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-100">
                  Describe Your Issue or Request *
                </label>
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us what you need help with or describe any issue..."
                  className="w-full rounded-md border border-[#E2E8F0] p-3 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-700"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {submitting ? "Sending..." : "Submit Support Request"}
              </button>

              <div className="pt-1 text-center">
                <a
                  href={buildSupportWhatsAppUrl(locale)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-emerald-700 dark:text-slate-100 dark:hover:text-emerald-300"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {locale === "ml"
                      ? "വേഗത്തിലുള്ള സഹായത്തിന് WhatsApp-ൽ ചാറ്റ് ചെയ്യുക"
                      : "Need instant help? Chat on WhatsApp"}
                  </span>
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
