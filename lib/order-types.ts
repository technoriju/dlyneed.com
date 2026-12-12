/** Shape of Order.addressSnapshot (a copy of the address at order time). */
export interface AddressSnapshot {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  type?: string;
}

/** Prefix of the event note written when an automatic refund fails. */
export const REFUND_FAILED_NOTE = "Refund failed";

/** True if an automatic refund for this order failed and must be retried by an admin. */
export function hasFailedRefund(events: Array<{ note: string | null }>): boolean {
  return events.some((e) => e.note?.startsWith(REFUND_FAILED_NOTE));
}
