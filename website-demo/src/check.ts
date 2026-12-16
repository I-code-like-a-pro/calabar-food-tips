// Checks for the "Book a demo" form. The server checks the same things again.

export function cleanName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function checkName(name: string): string {
  if (!name) return 'Please type your name.';
  if (name.length < 2) return 'Your name looks too short. Please type at least 2 letters.';
  if (name.length > 80) return 'Your name is too long. Please use 80 letters or fewer.';
  return '';
}

// Accepts 0803 123 4567, 08031234567, +234 803 123 4567, 2348031234567
// (also with dashes, dots or brackets). Returns +234XXXXXXXXXX or null.
export function normalisePhone(value: string): string | null {
  const raw = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  let national: string;
  if (digits.startsWith('234')) {
    national = digits.slice(3);
    if (national.length === 11 && national.startsWith('0')) national = national.slice(1);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    return null;
  }
  // Nigerian mobile numbers: 10 digits after +234, starting 70, 71, 80, 81, 90 or 91.
  return /^[789][01]\d{8}$/.test(national) ? '+234' + national : null;
}

export function checkPhone(raw: string): string {
  if (!raw.trim()) return 'Please type your phone number.';
  if (!normalisePhone(raw)) return 'That does not look like a Nigerian mobile number. Try it like this: 0803 123 4567.';
  return '';
}
