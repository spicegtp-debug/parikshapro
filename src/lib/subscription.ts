import { InstituteSubscription } from "@/types/schema";

export interface SubscriptionCheckResult {
  active: boolean;
  reason?: string;
}

export interface SubscriptionDisplayState {
  category: "trial" | "active" | "expired" | "suspended";
  daysLeft: number;
  isTrialExpiringSoon: boolean;
  validUntilLabel: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function isSubscriptionActive(
  subscription?: Partial<InstituteSubscription> | null,
  now?: Date | null
): SubscriptionCheckResult {
  if (!subscription) {
    return {
      active: false,
      reason: "No active subscription found for this institute.",
    };
  }

  if (subscription.status === "suspended") {
    return {
      active: false,
      reason: "Institute account is suspended. Contact ParikshaPro Admin.",
    };
  }

  if (subscription.status === "expired") {
    return {
      active: false,
      reason: "Institute subscription has expired. Please renew your plan.",
    };
  }

  if (subscription.status !== "active") {
    return {
      active: false,
      reason: `Subscription status is "${subscription.status || "inactive"}".`,
    };
  }

  if (!subscription.validUntil) {
    return {
      active: false,
      reason: "Subscription expiry date is missing.",
    };
  }

  const expiry = new Date(subscription.validUntil);
  if (Number.isNaN(expiry.getTime())) {
    return {
      active: false,
      reason: "Subscription expiry date is invalid.",
    };
  }

  const refDate = now === null ? null : now ?? new Date();
  if (refDate && expiry.getTime() < refDate.getTime()) {
    return {
      active: false,
      reason: `Subscription expired on ${expiry.toLocaleDateString()}.`,
    };
  }

  return { active: true };
}

export function getSubscriptionDisplayState(
  subscription?: Partial<InstituteSubscription> | null,
  now?: Date | null
): SubscriptionDisplayState {
  const validUntil = subscription?.validUntil || "";
  const parsedExpiry = validUntil ? new Date(validUntil) : null;
  const validUntilLabel =
    parsedExpiry && !Number.isNaN(parsedExpiry.getTime())
      ? parsedExpiry.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "—";

  const check = isSubscriptionActive(subscription, now);

  if (subscription?.status === "suspended") {
    return {
      category: "suspended",
      daysLeft: 0,
      isTrialExpiringSoon: false,
      validUntilLabel,
    };
  }

  if (!check.active) {
    return {
      category: "expired",
      daysLeft: 0,
      isTrialExpiringSoon: false,
      validUntilLabel,
    };
  }

  let daysLeft = 0;
  if (now && parsedExpiry && !Number.isNaN(parsedExpiry.getTime())) {
    daysLeft = Math.max(
      0,
      Math.ceil((parsedExpiry.getTime() - now.getTime()) / DAY_MS)
    );
  } else if (!now && parsedExpiry && !Number.isNaN(parsedExpiry.getTime())) {
    // Deterministic fallback before client hydration
    daysLeft = subscription?.plan === "trial" ? 5 : 30;
  }

  if (subscription?.plan === "trial") {
    return {
      category: "trial",
      daysLeft,
      isTrialExpiringSoon: now ? daysLeft < 7 : false,
      validUntilLabel,
    };
  }

  return {
    category: "active",
    daysLeft,
    isTrialExpiringSoon: false,
    validUntilLabel,
  };
}
