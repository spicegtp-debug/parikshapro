import { InstituteSubscription } from "@/types/schema";

export interface SubscriptionCheckResult {
  active: boolean;
  reason?: string;
}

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
