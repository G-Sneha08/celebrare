export function getPaymentRequestErrorMessage(message: string): string {
  switch (message) {
    case "EVENT_UNAVAILABLE":
      return "This event is no longer available.";
    case "PAYEE_NOT_CONFIGURED":
      return "The photographer has not configured a UPI ID for this event.";
    case "INVALID_PAYEE_DETAILS":
      return "The photographer's payment details are invalid. Please contact them.";
    case "PHOTOS_UNAVAILABLE":
      return "One or more selected photographs are no longer available.";
    case "PRICE_CHANGED":
      return "A photograph's price changed. Review the current prices before paying.";
    case "ACTIVE_REQUEST_EXISTS":
      return "A payment request for this event is already active in this browser session.";
    case "RATE_LIMITED":
      return "Too many payment requests were created recently. Please wait before trying again.";
    case "IDEMPOTENCY_CONFLICT":
      return "This checkout attempt cannot be reused. Review your selection and try again.";
    case "AMOUNT_OUT_OF_RANGE":
      return "The selected photographs exceed the supported payment amount.";
    case "INVALID_SELECTION":
      return "Review the selected photographs and try again.";
    default:
      return "We could not create the payment request. Please try again.";
  }
}
