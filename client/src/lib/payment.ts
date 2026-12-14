export type Brand = 'visa' | 'mastercard' | 'amex' | 'rupay' | 'card';

export function detectBrand(number: string): Brand {
  const digits = number.replace(/\D/g, '');
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(60|65|81|82)/.test(digits)) return 'rupay';
  return 'card';
}

export function brandLabel(brand: string | null | undefined): string {
  switch (brand) {
    case 'visa':
      return 'VISA';
    case 'mastercard':
      return 'Mastercard';
    case 'amex':
      return 'Amex';
    case 'rupay':
      return 'RuPay';
    case 'upi':
      return 'UPI';
    default:
      return 'Card';
  }
}

export function luhnValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

export function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 19);
  const brand = detectBrand(digits);
  if (brand === 'amex') {
    return digits.replace(/^(\d{4})(\d{0,6})(\d{0,5}).*/, (_match, a, b, c) => [a, b, c].filter(Boolean).join(' '));
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

export function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function expiryValid(value: string): boolean {
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const month = Number(match[1]);
  if (month < 1 || month > 12) return false;
  const year = 2000 + Number(match[2]);
  return new Date(year, month, 1).getTime() > Date.now();
}

export interface CardFormState {
  number: string;
  name: string;
  expiry: string;
  cvc: string;
}

export function validateCardForm(form: CardFormState): Record<string, string> {
  const errors: Record<string, string> = {};
  const digits = form.number.replace(/\D/g, '');
  if (!luhnValid(digits)) errors.number = 'Enter a valid card number.';
  if (form.name.trim().length < 2) errors.name = 'Enter the name on the card.';
  if (!expiryValid(form.expiry)) errors.expiry = 'Use a valid future date (MM/YY).';
  const brand = detectBrand(digits);
  const cvcLength = brand === 'amex' ? 4 : 3;
  if (!new RegExp(`^\\d{${cvcLength}}$`).test(form.cvc)) {
    errors.cvc = brand === 'amex' ? 'Amex uses a 4-digit CVC.' : 'Enter the 3-digit CVC.';
  }
  return errors;
}
