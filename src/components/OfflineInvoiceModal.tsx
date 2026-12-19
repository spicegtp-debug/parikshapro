"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Copy, Receipt, X } from "lucide-react";
import { toInstituteTitleCase } from "@/lib/format";

const OFFLINE_UPI_ID = "parikshapro@okhdfcbank";
const BANK_DETAILS = {
  accountName: "ParikshaPro EdTech Solutions Pvt Ltd",
  accountNumber: "50200089412377",
  ifsc: "HDFC0001245",
  branch: "MG Road, Ernakulam, Kerala",
};

interface OfflineInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  instituteName: string;
  initialPlan?: "monthly" | "annual";
}

export default function OfflineInvoiceModal({
  open,
  onClose,
  instituteName,
  initialPlan = "annual",
}: OfflineInvoiceModalProps) {
  const [invoicePlan, setInvoicePlan] = useState<"monthly" | "annual">(
    initialPlan
  );
  const [copiedPayment, setCopiedPayment] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);

  if (!open) return null;

  const invoiceAmount = invoicePlan === "annual" ? "₹12,000" : "₹1,500";
  const paymentCopyText = [
    `ParikshaPro Invoice Request — ${toInstituteTitleCase(instituteName)}`,
    `Plan: ${
      invoicePlan === "annual"
        ? "Annual Pro (₹12,000 / year)"
        : "Monthly Pro (₹1,500 / month)"
    }`,
    `UPI ID: ${OFFLINE_UPI_ID}`,
    `Account Name: ${BANK_DETAILS.accountName}`,
    `Account Number: ${BANK_DETAILS.accountNumber}`,
    `IFSC Code: ${BANK_DETAILS.ifsc}`,
    `Branch: ${BANK_DETAILS.branch}`,
  ].join("\n");

  const handleCopyPaymentDetails = async () => {
    await navigator.clipboard.writeText(paymentCopyText).catch(() => {});
    setCopiedPayment(true);
    setTimeout(() => setCopiedPayment(false), 2400);
  };

  return (
    <div className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-[#0F172A]/55 p-4 dark:bg-black/75">
      <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#0F172A] dark:text-sky-300" />
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Direct UPI &amp; Bank Transfer Invoice
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaymentConfirmed(false);
              onClose();
            }}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close invoice modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1.5 dark:text-slate-100">
              Select Plan for Invoice
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInvoicePlan("monthly")}
                className={`rounded-md border px-3 py-2 text-left font-medium ${
                  invoicePlan === "monthly"
                    ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-sky-400 dark:bg-[#2563EB]"
                    : "border-[#E2E8F0] bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                }`}
              >
                Monthly • ₹1,500
              </button>
              <button
                type="button"
                onClick={() => setInvoicePlan("annual")}
                className={`rounded-md border px-3 py-2 text-left font-medium ${
                  invoicePlan === "annual"
                    ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-sky-400 dark:bg-[#2563EB]"
                    : "border-[#E2E8F0] bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                }`}
              >
                Annual • ₹12,000
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-slate-700 dark:bg-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-100">Payable Amount:</span>
              <strong className="text-[#0F172A] dark:text-white">{invoiceAmount}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-100">UPI ID:</span>
              <code className="font-mono font-semibold text-[#2563EB] dark:text-sky-300">
                {OFFLINE_UPI_ID}
              </code>
            </div>
            <div className="border-t border-[#E2E8F0] pt-2 space-y-1 dark:border-slate-700">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-100">Account Name:</span>
                <span className="font-medium text-[#0F172A] text-right dark:text-white">
                  {BANK_DETAILS.accountName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-100">Account No:</span>
                <code className="font-mono font-medium text-[#0F172A] dark:text-white">
                  {BANK_DETAILS.accountNumber}
                </code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-100">IFSC Code:</span>
                <code className="font-mono font-medium text-[#0F172A] dark:text-white">
                  {BANK_DETAILS.ifsc}
                </code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-100">Branch:</span>
                <span className="text-slate-700 text-right dark:text-slate-100">
                  {BANK_DETAILS.branch}
                </span>
              </div>
            </div>
          </div>

          {paymentConfirmed && (
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Payment confirmation recorded for{" "}
                <strong>{invoiceAmount}</strong>. Our onboarding desk will
                verify your UTR and activate your institute account.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyPaymentDetails()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              {copiedPayment ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Payment Details
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setPaymentConfirmed(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirm Payment Sent
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
