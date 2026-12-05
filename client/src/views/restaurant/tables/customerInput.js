// Typing rules for the customer fields in Make Bill.

// "ram kumar das" -> "Ram Kumar Das", "s.k. das" -> "S.K. Das"
export const formatName = (text) => text.replace(/(^|[\s.])([a-z])/g, (match, before, letter) => before + letter.toUpperCase());

// The first letter, and the first letter after a full stop and a space.
export const formatSentences = (text) => text.replace(/(^\s*|\.\s+)([a-z])/g, (match, before, letter) => before + letter.toUpperCase());

// Digits only, at most 10. A pasted +91 number loses the country code.
export const formatPhone = (text) => {
  const digits = String(text || '').replace(/\D/g, '');
  return (digits.length >= 12 && digits.startsWith('91') ? digits.slice(2) : digits).slice(0, 10);
};

// Formats what was typed without moving the cursor, and returns the new value.
export function formatInput(event, format) {
  const input = event.target;
  const value = format(input.value);
  if (value !== input.value) {
    const caret = Math.min(format(input.value.slice(0, input.selectionStart)).length, value.length);
    input.value = value;
    input.setSelectionRange(caret, caret);
  }
  return value;
}
