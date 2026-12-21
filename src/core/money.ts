/**
 * Pure integer-cent monetary arithmetic, ISO 4217 currency validation,
 * ISO 3166-1 alpha-2 country validation, calendar date verification,
 * and ISO 13616 IBAN Mod-97 checksum verification.
 *
 * Zero floating-point operations are used for financial calculations.
 */

export const ISO_4217_CURRENCIES: ReadonlySet<string> = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
  'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CUC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD',
  'EGP', 'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP',
  'GMD', 'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HRK', 'HTG', 'HUF', 'IDR',
  'ILS', 'INR', 'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS',
  'KHR', 'KMF', 'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR',
  'LRD', 'LSL', 'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP',
  'MRU', 'MUR', 'MVR', 'MWK', 'MXN', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO',
  'NOK', 'NPR', 'NZD', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR', 'PLN',
  'PYG', 'QAR', 'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR', 'SDG',
  'SEK', 'SGD', 'SHP', 'SLE', 'SLL', 'SOS', 'SRD', 'SSP', 'STN', 'SVC',
  'SYP', 'SZL', 'THB', 'TJS', 'TMT', 'TND', 'TOP', 'TRY', 'TTD', 'TWD',
  'TZS', 'UAH', 'UGX', 'USD', 'UYU', 'UZS', 'VED', 'VES', 'VND', 'VUV',
  'WST', 'XAF', 'XCD', 'XOF', 'XPF', 'YER', 'ZAR', 'ZMW', 'ZWL',
]);

export const ISO_3166_ALPHA2_COUNTRIES: ReadonlySet<string> = new Set([
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AR', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BW', 'BY', 'BZ',
  'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ',
  'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ',
  'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET',
  'FI', 'FJ', 'FK', 'FM', 'FO', 'FR',
  'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GT', 'GU', 'GW', 'GY',
  'HK', 'HN', 'HR', 'HT', 'HU',
  'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT',
  'JE', 'JM', 'JO', 'JP',
  'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY',
  'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ',
  'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ',
  'OM',
  'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY',
  'QA',
  'RE', 'RO', 'RS', 'RU', 'RW',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ',
  'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ',
  'UA', 'UG', 'UM', 'US', 'UY', 'UZ',
  'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU',
  'WF', 'WS',
  'XK',
  'YE', 'YT',
  'ZA', 'ZM', 'ZW',
]);

/** Official ISO 13616 IBAN lengths for major European & SEPA countries */
const IBAN_COUNTRY_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22,
  CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FO: 18,
  FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, HR: 21, HU: 28, IE: 22,
  IL: 23, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MD: 24,
  ME: 22, MK: 19, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, RS: 22,
  SE: 24, SI: 19, SK: 24, SM: 27, TR: 26, UA: 29, VA: 22,
};

export interface ScaledDecimal {
  value: bigint;
  scale: number;
}

/**
 * Parses a decimal string or number into an exact scaled BigInt without floating-point rounding.
 */
export function parseScaledDecimal(raw: string | number | undefined | null): ScaledDecimal | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) return null;
  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2];
  const fracPart = match[3] ?? '';
  const combined = BigInt(intPart + fracPart);
  return {
    value: sign * combined,
    scale: fracPart.length,
  };
}

/**
 * Parses an EN 16931 monetary amount into exact integer cents (max 2 significant decimal places).
 * Rejects malformed strings and values with > 2 non-zero decimal digits.
 */
export function parseMonetaryCents(raw: string | number | undefined | null): number | null {
  const scaled = parseScaledDecimal(raw);
  if (!scaled) return null;

  let centsBigInt: bigint;
  if (scaled.scale === 0) {
    centsBigInt = scaled.value * 100n;
  } else if (scaled.scale === 1) {
    centsBigInt = scaled.value * 10n;
  } else if (scaled.scale === 2) {
    centsBigInt = scaled.value;
  } else {
    // Allow trailing zeros only (e.g., 100.000 -> 10000); reject non-zero sub-cent digits
    const factor = 10n ** BigInt(scaled.scale - 2);
    if (scaled.value % factor !== 0n) {
      return null;
    }
    centsBigInt = scaled.value / factor;
  }

  const num = Number(centsBigInt);
  if (!Number.isSafeInteger(num)) return null;
  return num;
}

/**
 * Formats an integer-cent value to a canonical 2-decimal string (e.g. 12345 -> "123.45").
 */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Divides numerator by positive denominator with exact half-away-from-zero rounding.
 */
function roundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error('Denominator must be positive');
  }
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const roundedAbs = (absNum * 2n + denominator) / (2n * denominator);
  return sign * roundedAbs;
}

/**
 * Computes exact VAT in integer cents using pure BigInt half-away-from-zero rounding.
 * Formula: round(basisCents * ratePercent / 100)
 */
export function calculateVatCents(basisCents: number, ratePercentRaw: string | number): number | null {
  const rate = parseScaledDecimal(ratePercentRaw);
  if (!rate) return null;
  const numerator = BigInt(basisCents) * rate.value;
  const denominator = 100n * (10n ** BigInt(rate.scale));
  const result = roundHalfAwayFromZero(numerator, denominator);
  const num = Number(result);
  return Number.isSafeInteger(num) ? num : null;
}

/**
 * Computes exact line net amount in integer cents from quantity and net unit price.
 * Formula: round(quantity * netPrice * 100)
 */
export function calculateLineNetCents(
  quantityRaw: string | number,
  netPriceRaw: string | number
): number | null {
  const qty = parseScaledDecimal(quantityRaw);
  const price = parseScaledDecimal(netPriceRaw);
  if (!qty || !price) return null;

  const totalScale = qty.scale + price.scale;
  const numerator = qty.value * price.value * 100n;
  const denominator = 10n ** BigInt(totalScale);
  const result = roundHalfAwayFromZero(numerator, denominator);
  const num = Number(result);
  return Number.isSafeInteger(num) ? num : null;
}

/**
 * Normalizes a VAT rate string into a canonical key for deterministic grouping (e.g. "19.00" -> "19", "7.70" -> "7.7").
 */
export function normalizeRateKey(rateRaw: string | number | undefined): string {
  const scaled = parseScaledDecimal(rateRaw);
  if (!scaled) return String(rateRaw ?? '').trim();
  const sign = scaled.value < 0n ? '-' : '';
  const absStr = (scaled.value < 0n ? -scaled.value : scaled.value).toString();
  if (scaled.scale === 0) return `${sign}${absStr}`;
  const padded = absStr.padStart(scaled.scale + 1, '0');
  const intPart = padded.slice(0, padded.length - scaled.scale);
  const fracPart = padded.slice(padded.length - scaled.scale).replace(/0+$/, '');
  return fracPart ? `${sign}${intPart}.${fracPart}` : `${sign}${intPart}`;
}

/**
 * Validates an IBAN according to ISO 13616 (structure, country length, and Mod-97 checksum == 1).
 */
export function validateIbanMod97(rawIban: string): {
  valid: boolean;
  normalized: string;
  reason?: string;
} {
  const normalized = rawIban.replace(/\s+/g, '').toUpperCase();
  if (normalized.length < 15 || normalized.length > 34) {
    return {
      valid: false,
      normalized,
      reason: `IBAN length must be 15–34 characters (got ${normalized.length}).`,
    };
  }
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'IBAN must start with 2 country letters, 2 check digits, followed by alphanumeric BBAN.',
    };
  }
  const country = normalized.slice(0, 2);
  const expectedLength = IBAN_COUNTRY_LENGTHS[country];
  if (expectedLength !== undefined && normalized.length !== expectedLength) {
    return {
      valid: false,
      normalized,
      reason: `Country ${country} IBAN must be exactly ${expectedLength} characters (got ${normalized.length}).`,
    };
  }

  // Move first 4 chars to end and expand A=10..Z=35, then compute iterative mod 97
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      // '0'..'9'
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else {
      // 'A'..'Z' -> 10..35 (two decimal digits)
      const val = code - 55;
      remainder = (remainder * 100 + val) % 97;
    }
  }

  if (remainder !== 1) {
    return {
      valid: false,
      normalized,
      reason: `ISO 13616 Mod-97 checksum failed (remainder ${remainder}, expected 1).`,
    };
  }

  return { valid: true, normalized };
}

/**
 * Validates calendar dates in either YYYYMMDD (CII format 102) or YYYY-MM-DD (UBL).
 */
export function validateCalendarDate(
  raw: string,
  expectedFormat: 'YYYYMMDD' | 'YYYY-MM-DD' | 'ANY'
): { valid: boolean; normalizedIso?: string; normalizedCii102?: string; reason?: string } {
  const trimmed = raw.trim();
  let year: number;
  let month: number;
  let day: number;

  const matchCii = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  const matchIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);

  if (expectedFormat === 'YYYYMMDD') {
    if (!matchCii) {
      return { valid: false, reason: 'Expected CII format 102 date (YYYYMMDD).' };
    }
    year = Number(matchCii[1]);
    month = Number(matchCii[2]);
    day = Number(matchCii[3]);
  } else if (expectedFormat === 'YYYY-MM-DD') {
    if (!matchIso) {
      return { valid: false, reason: 'Expected ISO 8601 date (YYYY-MM-DD).' };
    }
    year = Number(matchIso[1]);
    month = Number(matchIso[2]);
    day = Number(matchIso[3]);
  } else {
    const m = matchIso ?? matchCii;
    if (!m) {
      return { valid: false, reason: 'Expected date in YYYY-MM-DD or YYYYMMDD format.' };
    }
    year = Number(m[1]);
    month = Number(m[2]);
    day = Number(m[3]);
  }

  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, reason: `Date components out of range (${trimmed}).` };
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return { valid: false, reason: `Non-existent calendar date (${trimmed}).` };
  }

  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    valid: true,
    normalizedIso: `${yyyy}-${mm}-${dd}`,
    normalizedCii102: `${yyyy}${mm}${dd}`,
  };
}
