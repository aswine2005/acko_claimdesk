/**
 * Customer-facing copy and static Tailwind classes for every claim status.
 * Keep classes as full strings so Tailwind can see them in the content scan.
 */
export const STATUS_META = {
  SUBMITTED: {
    label: "Submitted",
    customerLabel: "Submitted",
    step: 1,
    badge: "bg-sky-50 text-sky-700 ring-sky-200",
    dot: "bg-sky-500",
    customerTitle: "We've got your claim",
    customerBody:
      "Your claim is in the queue. An assessor will review it and tell you what's needed next.",
    next: "An assessor reviews your claim and updates you here.",
    actionNeeded: null,
  },
  DOCS_PENDING: {
    label: "Documents pending",
    customerLabel: "Documents needed",
    step: 2,
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
    customerTitle: "We need a few documents",
    customerBody:
      "Upload the items listed on this claim so we can keep the review moving.",
    next: "We resume the review as soon as your documents arrive.",
    actionNeeded: "Upload the documents listed below.",
  },
  MANUAL_REVIEW: {
    label: "Manual review",
    customerLabel: "Under review",
    step: 3,
    badge: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    dot: "bg-indigo-500",
    customerTitle: "A specialist is reviewing your claim",
    customerBody:
      "Most claims are straightforward. Yours needs a closer look before we can decide.",
    next: "A claims specialist reviews the estimate and documents.",
    actionNeeded: null,
  },
  SENIOR_REVIEW: {
    label: "Senior review",
    customerLabel: "Expert review",
    step: 3,
    badge: "bg-violet-50 text-violet-700 ring-violet-200",
    dot: "bg-violet-500",
    customerTitle: "A senior assessor is on it",
    customerBody:
      "Your claim has been escalated for a more detailed assessment. This is normal for larger claims.",
    next: "A senior assessor reviews the claim and confirms the outcome.",
    actionNeeded: null,
  },
  CUSTOMER_CONFIRMATION_PENDING: {
    label: "Customer confirmation pending",
    customerLabel: "Your decision needed",
    step: 3,
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
    customerTitle: "Your decision is needed",
    customerBody:
      "For a small claim, the no-claim bonus you would lose can be worth more than the payout. The team will explain your options.",
    next: "Tell us whether you want to continue with the claim.",
    actionNeeded: "Review the team's note and confirm how to proceed.",
  },
  FAST_TRACK_APPROVED: {
    label: "Fast-track approved",
    customerLabel: "Approved",
    step: 4,
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    customerTitle: "Your claim is approved",
    customerBody:
      "Your repair has been approved under the fast-track process. The garage or payout team will contact you.",
    next: "Repair authorisation or reimbursement is processed.",
    actionNeeded: null,
  },
  APPROVED: {
    label: "Approved",
    customerLabel: "Approved",
    step: 4,
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    customerTitle: "Your claim is approved",
    customerBody:
      "The assessment is complete and your claim has been approved. The settlement team will be in touch.",
    next: "Settlement or repair authorisation is processed.",
    actionNeeded: null,
  },
  REJECT_RECOMMENDED: {
    label: "Rejection recommended",
    customerLabel: "Under final review",
    step: 3,
    badge: "bg-orange-50 text-orange-700 ring-orange-200",
    dot: "bg-orange-500",
    customerTitle: "Your claim is in final review",
    customerBody:
      "A senior reviewer is checking the assessment before any decision is confirmed with you.",
    next: "A senior reviewer confirms the outcome before we contact you.",
    actionNeeded: null,
  },
  REJECTED: {
    label: "Rejected",
    customerLabel: "Not payable",
    step: 5,
    badge: "bg-rose-50 text-rose-700 ring-rose-200",
    dot: "bg-rose-500",
    customerTitle: "This claim isn't payable",
    customerBody:
      "Based on the policy terms, this claim cannot be paid. If you think this is wrong, contact the claims team.",
    next: "The claims team can explain the decision and next steps.",
    actionNeeded: "Contact the claims team if you need a review.",
  },
  SETTLED: {
    label: "Settled",
    customerLabel: "Settled",
    step: 5,
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    customerTitle: "Claim settled",
    customerBody:
      "The claim is complete and the settlement has been processed. Thank you for your patience.",
    next: "Nothing further is needed from you.",
    actionNeeded: null,
  },
  AUTO_CLOSED: {
    label: "Auto-closed",
    customerLabel: "Closed",
    step: 5,
    badge: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-400",
    customerTitle: "Claim closed",
    customerBody:
      "This claim was closed because we didn't receive the requested documents in time. You can contact the team to reopen it.",
    next: "Contact the claims team if you still want to pursue this claim.",
    actionNeeded: "Contact the claims team to reopen the claim.",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    customerLabel: "Withdrawn",
    step: 5,
    badge: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-400",
    customerTitle: "Claim withdrawn",
    customerBody:
      "You chose not to pursue this claim, so the no-claim bonus on the policy is protected.",
    next: "Nothing further is needed. You can file a new claim at any time.",
    actionNeeded: null,
  },
};

export function statusMeta(status) {
  return (
    STATUS_META[status] || {
      label: status || "Unknown",
      customerLabel: "In progress",
      step: 1,
      badge: "bg-slate-100 text-slate-600 ring-slate-200",
      dot: "bg-slate-400",
      customerTitle: "Claim in progress",
      customerBody: "We'll update this page as the claim moves forward.",
      next: "The claims team will update you here.",
      actionNeeded: null,
    }
  );
}

export const STATUS_FILTER_ORDER = [
  "SUBMITTED",
  "DOCS_PENDING",
  "MANUAL_REVIEW",
  "SENIOR_REVIEW",
  "CUSTOMER_CONFIRMATION_PENDING",
  "FAST_TRACK_APPROVED",
  "APPROVED",
  "REJECT_RECOMMENDED",
  "REJECTED",
  "SETTLED",
  "AUTO_CLOSED",
  "WITHDRAWN",
];
