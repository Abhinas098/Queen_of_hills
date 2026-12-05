// Shared fallback text for tenant docs saved before guestDeclarationText existed —
// req.tenant/tenant records are frequently read via .lean() (tenantResolver.js), so the
// Tenant schema's own default does not retroactively apply to already-existing documents.
// Keeping this in one place avoids the login (handleToken.js) and /auth/me
// (authController.js) pipelines drifting to two different wordings over time.
const DEFAULT_GUEST_DECLARATION_TEXT =
  'I hereby declare that the particulars furnished above are true and correct to the best of my knowledge. I agree to abide by the rules and regulations of the hotel. I am aware that the hotel has the right to take any action deemed necessary in case of any misbehaviour or violation of hotel policies. In case of foreign guests — The above particulars are correct as per the travel documents produced.';

// Reservation Confirmation Slip's "Reservation Terms & Conditions" section (2026-08-17) — one
// line per term, split on "\n" by the print builder (client/src/views/hotel/transactions/
// printReservationConfirmationSlip.js) into a numbered list. Same reasoning as
// DEFAULT_GUEST_DECLARATION_TEXT above: kept in one place so the printed default and any Super
// Admin UI placeholder never drift apart.
const DEFAULT_RESERVATION_TERMS_TEXT = [
  'Hotel reserves the right of admission.',
  'Standard check-in and check-out times apply as per hotel policy. Early check-in / late check-out is subject to availability and may be chargeable.',
  'The room rate shown above is inclusive of applicable GST — this is the amount payable by the guest.',
  'This reservation is confirmed subject to guarantee, either by advance payment or credit arrangement as agreed with the hotel.',
  'Any cancellation or no-show may attract charges as per the hotel\'s cancellation policy.',
  'This confirmation is subject to the hotel\'s standard terms and conditions.',
].join('\n');

module.exports = { DEFAULT_GUEST_DECLARATION_TEXT, DEFAULT_RESERVATION_TERMS_TEXT };
