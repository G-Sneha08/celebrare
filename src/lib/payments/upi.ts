import { upiIdSchema } from "../validations/auth";

const MAX_AMOUNT_PAISE = 2_147_483_647;
const UPI_REFERENCE_PATTERN = /^[a-z0-9_-]{1,35}$/i;

export type UpiPaymentDetails = {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  paymentReference: string;
  transactionReference: string;
};

export function formatPaiseAsRupees(amountPaise: number): string {
  if (
    !Number.isSafeInteger(amountPaise) ||
    amountPaise < 0
  ) {
    throw new RangeError("Amount must be a valid integer number of paise.");
  }

  const rupees = Math.floor(amountPaise / 100);
  const paise = String(amountPaise % 100).padStart(2, "0");
  return `₹${new Intl.NumberFormat("en-IN").format(rupees)}.${paise}`;
}

export function createUpiPaymentUri(details: UpiPaymentDetails): string {
  const upiId = upiIdSchema.safeParse(details.upiId);

  if (!upiId.success) {
    throw new Error("The photographer UPI ID is invalid.");
  }

  if (!details.payeeName.trim() || details.payeeName.length > 80) {
    throw new Error("The photographer name is invalid.");
  }

  if (
    !Number.isSafeInteger(details.amountPaise) ||
    details.amountPaise < 1 ||
    details.amountPaise > MAX_AMOUNT_PAISE
  ) {
    throw new RangeError("Amount must be a valid integer number of paise.");
  }

  if (
    !UPI_REFERENCE_PATTERN.test(details.paymentReference) ||
    !UPI_REFERENCE_PATTERN.test(details.transactionReference)
  ) {
    throw new Error("The payment reference is invalid.");
  }

  const parameters = new URLSearchParams({
    pa: upiId.data,
    pn: details.payeeName.trim(),
    am: `${Math.floor(details.amountPaise / 100)}.${String(
      details.amountPaise % 100,
    ).padStart(2, "0")}`,
    cu: "INR",
    tn: details.paymentReference,
    tr: details.transactionReference,
  });

  return `upi://pay?${parameters.toString()}`;
}
