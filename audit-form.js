'use strict';

function phoneDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function normalizeUsPhone(value) {
  let digits = phoneDigits(value);
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return digits;
}

function phoneCharsOk(value) {
  return /^[+\d\s().-]+$/.test(String(value || '').trim());
}

function phoneError(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'Enter a mobile number.';
  if (!phoneCharsOk(raw)) return 'Enter a US phone number, like (555) 123-4567 or 555-123-4567.';
  const digits = normalizeUsPhone(raw);
  if (digits.length < 10) return 'That phone number looks too short. Enter a 10-digit US number, like (555) 123-4567.';
  if (digits.length !== 10) return 'Enter a 10-digit US phone number, like (555) 123-4567.';
  return '';
}

function isValidUsPhone(value) {
  return phoneError(value) === '';
}

const api = { phoneDigits, normalizeUsPhone, phoneCharsOk, phoneError, isValidUsPhone };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.AuditForm = api;
