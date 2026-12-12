/**
 * Part B, B4. A rejection recommendation never produces a customer message.
 * The caller writes these rows to the notification outbox.
 */
export function notificationsForNewClaim({
  status,
  estimatedPayableInr,
  ncbStakeInr,
  missingDocuments = [],
}) {
  const rows = [{ template: "ACK", audience: "customer" }];

  if (status === "DOCS_PENDING") {
    rows.push({
      template: "DOCS_MISSING",
      audience: "customer",
      payload: { missing_documents: [...missingDocuments] },
    });
  } else if (status === "FAST_TRACK_APPROVED") {
    rows.push({
      template: "APPROVED",
      audience: "customer",
      payload: { estimated_payable_inr: estimatedPayableInr },
    });
  } else if (status === "CUSTOMER_CONFIRMATION_PENDING") {
    rows.push({
      template: "NCB_ADVISORY",
      audience: "customer",
      payload: {
        estimated_payable_inr: estimatedPayableInr,
        ncb_stake_inr: ncbStakeInr,
      },
    });
  }

  return rows;
}

export function notificationForSla(action, extra = {}) {
  if (action === "REMINDER_SENT") return { template: "REMINDER", audience: "customer", payload: extra };
  if (action === "AUTO_CLOSED") return { template: "AUTO_CLOSED", audience: "customer", payload: extra };
  if (action === "SLA_BREACH") return { template: "SLA_BREACH", audience: "ops_lead", payload: extra };
  return null;
}
