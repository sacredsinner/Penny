export const CURRENCY_SYMBOLS = {
  NPR: 'Rs ',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AUD: 'A$',
  CAD: 'C$',
  INR: '₹',
  JPY: '¥',
  NZD: 'NZ$'
};

export function formatMoney(amount, currency = 'USD') {
  const num = typeof amount === 'number' ? amount : parseFloat(amount) || 0;
  const sym = CURRENCY_SYMBOLS[currency.toUpperCase()] || `${currency.toUpperCase()} `;
  
  // Whole amounts (most NPR alerts) read better without ".00"
  const whole = Math.abs(num - Math.round(num)) < 0.005;
  return `${sym}${num.toLocaleString(undefined, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2
  })}`;
}
