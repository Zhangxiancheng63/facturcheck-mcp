import { extractInvoice } from './extract.js';
import {
  ISO_3166_ALPHA2_COUNTRIES,
  ISO_4217_CURRENCIES,
  calculateVatCents,
  formatCents,
  normalizeRateKey,
  parseScaledDecimal,
  validateCalendarDate,
  validateIbanMod97,
} from './money.js';
import type {
  ParsedInvoice,
  ValidationIssue,
  ValidationOptions,
  ValidationResult,
} from './types.js';
import { XmlParseError, XmlSecurityError, parseXml } from './xmlParser.js';

/** EN 16931 allowed UNTDID 1001 document type codes */
const EN16931_TYPE_CODES: ReadonlySet<string> = new Set([
  '71', '80', '82', '84', '102', '218', '219', '326', '331', '380',
  '381', '383', '384', '386', '388', '389', '393', '395', '575',
  '623', '751', '780', '817', '870', '875', '876', '877',
]);

/** German XRechnung BR-DE-17 allowed type codes */
const XRECHNUNG_TYPE_CODES: ReadonlySet<string> = new Set([
  '326', '380', '384', '389', '381', '875', '876', '877',
]);

/** Valid KoSIT XRechnung specification identifiers (BT-24) */
const VALID_XRECHNUNG_SPEC_IDS: readonly string[] = [
  'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  'urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.3',
  'urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.2',
  'urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.1',
  'urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.0',
  'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0',
];

const ZERO_TAX_CATEGORIES: ReadonlySet<string> = new Set(['Z', 'E', 'AE', 'K', 'G', 'O']);

/** Official German public-sector Leitweg-ID format hint (e.g. 04011000-12345-03 or 991-12345-12) */
const LEITWEG_ID_REGEX = /^\d{2,12}(-[A-Za-z0-9]{1,30})?(-\d{2})$/;

export function validateEn16931Xml(
  xml: string,
  options: ValidationOptions = {}
): ValidationResult {
  const issues: ValidationIssue[] = [];
  let rulesEvaluated = 0;

  // Step 1: Secure deterministic XML parsing (blocks XXE / <!DOCTYPE / <!ENTITY)
  let root;
  try {
    rulesEvaluated += 2; // SEC-XXE-01 & XML-01
    root = parseXml(xml);
  } catch (err) {
    if (err instanceof XmlSecurityError) {
      issues.push({
        ruleId: err.ruleId,
        btTerm: 'XML',
        severity: 'error',
        expected: 'No <!DOCTYPE>, <!ENTITY>, inline DTD, or custom entities',
        actual: err.detail,
        message: err.message,
        fixHint:
          'Remove <!DOCTYPE ...>, <!ENTITY ...>, and any custom entity references from the XML payload.',
        location: 'Document root',
      });
    } else if (err instanceof XmlParseError) {
      issues.push({
        ruleId: 'XML-01',
        btTerm: 'SYNTAX',
        severity: 'error',
        expected: 'Well-formed XML document',
        actual: `Parse error at character offset ${err.position}`,
        message: err.message,
        fixHint: 'Fix unclosed/mismatched tags, quotes, or illegal XML characters and re-validate.',
        location: `Offset ${err.position}`,
      });
    } else {
      issues.push({
        ruleId: 'XML-01',
        btTerm: 'SYNTAX',
        severity: 'error',
        expected: 'Well-formed XML document',
        actual: String(err),
        message: 'Unexpected XML parsing failure.',
        fixHint: 'Provide a valid UTF-8 XML invoice string.',
      });
    }

    return buildResult(null, issues, false, rulesEvaluated);
  }

  // Step 2: Extract structured EN 16931 fields for CII / UBL 2.1
  const invoice = extractInvoice(root);

  if (invoice.syntax === 'UNKNOWN') {
    issues.push({
      ruleId: 'XML-01',
      btTerm: 'SYNTAX',
      severity: 'error',
      expected: 'Root element CrossIndustryInvoice (CII), Invoice (UBL), or CreditNote (UBL)',
      actual: `<${root.rawTag}>`,
      message: `Unrecognized e-invoice root element "<${root.rawTag}>".`,
      fixHint:
        'Provide an UN/CEFACT CII CrossIndustryInvoice (ZUGFeRD / Factur-X) or OASIS UBL 2.1 Invoice / CreditNote (XRechnung / Peppol BIS 3.0).',
      location: root.rawTag,
    });
    return buildResult(invoice, issues, false, rulesEvaluated);
  }

  const germanXRechnungApplied =
    Boolean(options.germanXRechnung) ||
    invoice.profile === 'XRECHNUNG' ||
    Boolean(invoice.specificationId?.toLowerCase().includes('xrechnung'));

  // Step 3: Mandatory Business Rules (BR-01 .. BR-16, BR-21)
  rulesEvaluated += runMandatoryRules(invoice, issues);

  // Step 4: Format & Date & IBAN & VAT ID Rules
  rulesEvaluated += runFormatRules(invoice, issues);

  // Step 5: Exact Integer-Cent Arithmetic Reconciliation (BR-CO-10 .. BR-CO-18, BR-S-08, BR-Z-09)
  rulesEvaluated += runCalculationAndVatRules(invoice, issues);

  // Step 6: German XRechnung Rules (BR-DE-1, BR-DE-2, BR-DE-15, BR-DE-17, BR-DE-21, BR-DE-23-a)
  if (germanXRechnungApplied) {
    rulesEvaluated += runGermanXRechnungRules(invoice, issues);
  }

  return buildResult(invoice, issues, germanXRechnungApplied, rulesEvaluated);
}

function runMandatoryRules(inv: ParsedInvoice, issues: ValidationIssue[]): number {
  let count = 0;

  // BR-01: BT-24 Specification ID
  count++;
  if (!inv.specificationId) {
    issues.push({
      ruleId: 'BR-01',
      btTerm: 'BT-24',
      severity: 'error',
      expected: 'Non-empty EN 16931 specification URN',
      actual: '(missing)',
      message: 'Specification identifier (BT-24) is missing.',
      fixHint:
        inv.syntax === 'CII'
          ? 'Add <ram:ID>urn:cen.eu:en16931:2017</ram:ID> under ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter.'
          : 'Add <cbc:CustomizationID>urn:cen.eu:en16931:2017</cbc:CustomizationID> directly under the root element.',
    });
  }

  // BR-02: BT-1 Invoice Number
  count++;
  if (!inv.invoiceNumber) {
    issues.push({
      ruleId: 'BR-02',
      btTerm: 'BT-1',
      severity: 'error',
      expected: 'Non-empty invoice number',
      actual: '(missing)',
      message: 'Invoice number (BT-1) is missing.',
      fixHint:
        inv.syntax === 'CII'
          ? 'Add <ram:ID>INV-2026-001</ram:ID> inside ExchangedDocument.'
          : 'Add <cbc:ID>INV-2026-001</cbc:ID> inside the root Invoice/CreditNote element.',
    });
  }

  // BR-03: BT-2 Issue Date
  count++;
  if (!inv.issueDate) {
    issues.push({
      ruleId: 'BR-03',
      btTerm: 'BT-2',
      severity: 'error',
      expected: inv.syntax === 'CII' ? 'YYYYMMDD (format="102")' : 'YYYY-MM-DD',
      actual: '(missing)',
      message: 'Invoice issue date (BT-2) is missing.',
      fixHint:
        inv.syntax === 'CII'
          ? 'Add <udt:DateTimeString format="102">20260115</udt:DateTimeString> under ExchangedDocument/IssueDateTime.'
          : 'Add <cbc:IssueDate>2026-01-15</cbc:IssueDate>.',
    });
  }

  // BR-04: BT-3 Type Code
  count++;
  if (!inv.typeCode) {
    issues.push({
      ruleId: 'BR-04',
      btTerm: 'BT-3',
      severity: 'error',
      expected: 'Valid UNTDID 1001 type code (e.g. 380, 381, 384, 389)',
      actual: '(missing)',
      message: 'Invoice type code (BT-3) is missing.',
      fixHint: 'Set BT-3 to "380" (Commercial Invoice) or "381" (Credit Note).',
    });
  } else if (!EN16931_TYPE_CODES.has(inv.typeCode)) {
    issues.push({
      ruleId: 'BR-04',
      btTerm: 'BT-3',
      severity: 'error',
      expected: 'EN 16931 UNTDID 1001 code (380, 381, 384, 389, 326, 386, ...)',
      actual: inv.typeCode,
      message: `Invoice type code "${inv.typeCode}" is not a permitted EN 16931 UNTDID 1001 code.`,
      fixHint: 'Change BT-3 to "380" for a standard commercial invoice or "381" for a credit note.',
    });
  }

  // BR-05: BT-5 Currency Code
  count++;
  if (!inv.currencyCode) {
    issues.push({
      ruleId: 'BR-05',
      btTerm: 'BT-5',
      severity: 'error',
      expected: 'Valid 3-letter ISO 4217 currency code (e.g. EUR)',
      actual: '(missing)',
      message: 'Invoice currency code (BT-5) is missing.',
      fixHint: 'Add an ISO 4217 3-letter currency code such as "EUR".',
    });
  } else if (!ISO_4217_CURRENCIES.has(inv.currencyCode)) {
    issues.push({
      ruleId: 'BR-05',
      btTerm: 'BT-5',
      severity: 'error',
      expected: 'Valid uppercase ISO 4217 currency code (e.g. EUR, USD, GBP, CHF)',
      actual: inv.currencyCode,
      message: `Currency code "${inv.currencyCode}" is not a valid ISO 4217 currency.`,
      fixHint: 'Replace BT-5 with a valid uppercase 3-letter ISO 4217 code such as "EUR".',
    });
  }

  // BR-06: BT-27 Seller Name
  count++;
  if (!inv.seller.name) {
    issues.push({
      ruleId: 'BR-06',
      btTerm: 'BT-27',
      severity: 'error',
      expected: 'Non-empty Seller name',
      actual: '(missing)',
      message: 'Seller name (BT-27) is missing.',
      fixHint: 'Provide Seller legal name in SellerTradeParty/Name (CII) or PartyLegalEntity/RegistrationName (UBL).',
    });
  }

  // BR-07: BT-44 Buyer Name
  count++;
  if (!inv.buyer.name) {
    issues.push({
      ruleId: 'BR-07',
      btTerm: 'BT-44',
      severity: 'error',
      expected: 'Non-empty Buyer name',
      actual: '(missing)',
      message: 'Buyer name (BT-44) is missing.',
      fixHint: 'Provide Buyer legal name in BuyerTradeParty/Name (CII) or PartyLegalEntity/RegistrationName (UBL).',
    });
  }

  // BR-08 & BR-09: Seller Country Code (BT-40)
  count += 2;
  if (!inv.seller.countryCode) {
    issues.push({
      ruleId: 'BR-08',
      btTerm: 'BT-40',
      severity: 'error',
      expected: 'Seller postal address with ISO 3166-1 alpha-2 country code',
      actual: '(missing)',
      message: 'Seller country code (BT-40) is missing from Seller postal address (BG-5).',
      fixHint: 'Add Seller CountryID / IdentificationCode (e.g. "DE").',
    });
  } else if (!ISO_3166_ALPHA2_COUNTRIES.has(inv.seller.countryCode)) {
    issues.push({
      ruleId: 'BR-09',
      btTerm: 'BT-40',
      severity: 'error',
      expected: 'Valid uppercase ISO 3166-1 alpha-2 code (e.g. DE, FR, NL)',
      actual: inv.seller.countryCode,
      message: `Seller country code "${inv.seller.countryCode}" is not a valid ISO 3166-1 alpha-2 code.`,
      fixHint: 'Replace Seller country code (BT-40) with a valid 2-letter uppercase ISO country code.',
    });
  }

  // BR-10 & BR-11: Buyer Country Code (BT-55)
  count += 2;
  if (!inv.buyer.countryCode) {
    issues.push({
      ruleId: 'BR-10',
      btTerm: 'BT-55',
      severity: 'error',
      expected: 'Buyer postal address with ISO 3166-1 alpha-2 country code',
      actual: '(missing)',
      message: 'Buyer country code (BT-55) is missing from Buyer postal address (BG-8).',
      fixHint: 'Add Buyer CountryID / IdentificationCode (e.g. "DE" or "FR").',
    });
  } else if (!ISO_3166_ALPHA2_COUNTRIES.has(inv.buyer.countryCode)) {
    issues.push({
      ruleId: 'BR-11',
      btTerm: 'BT-55',
      severity: 'error',
      expected: 'Valid uppercase ISO 3166-1 alpha-2 code (e.g. DE, FR, NL)',
      actual: inv.buyer.countryCode,
      message: `Buyer country code "${inv.buyer.countryCode}" is not a valid ISO 3166-1 alpha-2 code.`,
      fixHint: 'Replace Buyer country code (BT-55) with a valid 2-letter uppercase ISO country code.',
    });
  }

  // BR-12..BR-15: Mandatory Monetary Totals
  count += 4;
  if (inv.totals.lineExtensionAmountCents === null) {
    issues.push({
      ruleId: 'BR-12',
      btTerm: 'BT-106',
      severity: 'error',
      expected: 'Valid monetary amount (max 2 decimals)',
      actual: inv.totals.lineExtensionAmountRaw ?? '(missing)',
      message: 'Sum of Invoice line net amount (BT-106) is missing or has invalid decimal format.',
      fixHint: 'Provide BT-106 as a 2-decimal number (e.g. "1000.00").',
    });
  }
  if (inv.totals.taxBasisTotalAmountCents === null) {
    issues.push({
      ruleId: 'BR-13',
      btTerm: 'BT-109',
      severity: 'error',
      expected: 'Valid monetary amount (max 2 decimals)',
      actual: inv.totals.taxBasisTotalAmountRaw ?? '(missing)',
      message: 'Invoice total amount without VAT (BT-109) is missing or has invalid decimal format.',
      fixHint: 'Provide BT-109 as a 2-decimal number equal to BT-106 - BT-107 + BT-108.',
    });
  }
  if (inv.totals.grandTotalAmountCents === null) {
    issues.push({
      ruleId: 'BR-14',
      btTerm: 'BT-112',
      severity: 'error',
      expected: 'Valid monetary amount (max 2 decimals)',
      actual: inv.totals.grandTotalAmountRaw ?? '(missing)',
      message: 'Invoice total amount with VAT (BT-112) is missing or has invalid decimal format.',
      fixHint: 'Provide BT-112 as a 2-decimal number equal to BT-109 + BT-110.',
    });
  }
  if (inv.totals.duePayableAmountCents === null) {
    issues.push({
      ruleId: 'BR-15',
      btTerm: 'BT-115',
      severity: 'error',
      expected: 'Valid monetary amount (max 2 decimals)',
      actual: inv.totals.duePayableAmountRaw ?? '(missing)',
      message: 'Amount due for payment (BT-115) is missing or has invalid decimal format.',
      fixHint: 'Provide BT-115 as a 2-decimal number equal to BT-112 - BT-113 + BT-114.',
    });
  }

  // BR-16 & BR-21: At least one line & line completeness
  count += 2;
  if (inv.lines.length === 0) {
    issues.push({
      ruleId: 'BR-16',
      btTerm: 'BG-25',
      severity: 'error',
      expected: 'At least 1 Invoice line (BG-25)',
      actual: '0 lines',
      message: 'Invoice must contain at least one Invoice line (BG-25).',
      fixHint: 'Add at least one IncludedSupplyChainTradeLineItem (CII) or InvoiceLine (UBL).',
    });
  } else {
    inv.lines.forEach((line, idx) => {
      const loc = `Line #${idx + 1}${line.id ? ` (ID ${line.id})` : ''}`;
      const missing: string[] = [];
      if (!line.id) missing.push('BT-126 (Line ID)');
      if (!line.name) missing.push('BT-153 (Item Name)');
      if (!line.quantityRaw || !parseScaledDecimal(line.quantityRaw)) missing.push('BT-129 (Quantity)');
      if (!line.unitCode) missing.push('BT-130 (Unit Code)');
      if (!line.netPriceRaw || !parseScaledDecimal(line.netPriceRaw)) missing.push('BT-146 (Net Price)');
      if (line.lineNetAmountCents === null) missing.push('BT-131 (Line Net Amount)');

      if (missing.length > 0) {
        issues.push({
          ruleId: 'BR-21',
          btTerm: 'BG-25',
          severity: 'error',
          expected: 'Complete line fields: BT-126, BT-153, BT-129, BT-130, BT-146, BT-131',
          actual: `Missing/invalid: ${missing.join(', ')}`,
          message: `${loc} is missing mandatory EN 16931 fields: ${missing.join(', ')}.`,
          fixHint: `Populate ${missing.join(', ')} on ${loc}.`,
          location: loc,
        });
      }
    });
  }

  return count;
}

function runFormatRules(inv: ParsedInvoice, issues: ValidationIssue[]): number {
  let count = 0;

  // BR-03-FMT: Issue Date & Due Date format
  count++;
  if (inv.issueDate) {
    const expectedFmt = inv.syntax === 'CII' ? 'YYYYMMDD' : 'YYYY-MM-DD';
    const check = validateCalendarDate(inv.issueDate, expectedFmt);
    if (!check.valid) {
      issues.push({
        ruleId: 'BR-03-FMT',
        btTerm: 'BT-2',
        severity: 'error',
        expected: expectedFmt,
        actual: inv.issueDate,
        message: `Invalid Invoice issue date "${inv.issueDate}": ${check.reason}`,
        fixHint:
          inv.syntax === 'CII'
            ? 'Format BT-2 as YYYYMMDD with attribute format="102" (e.g. 20260315).'
            : 'Format BT-2 as ISO 8601 YYYY-MM-DD (e.g. 2026-03-15).',
      });
    } else if (inv.syntax === 'CII' && inv.issueDateFormat && inv.issueDateFormat !== '102') {
      issues.push({
        ruleId: 'BR-03-FMT',
        btTerm: 'BT-2',
        severity: 'error',
        expected: 'format="102"',
        actual: `format="${inv.issueDateFormat}"`,
        message: `CII IssueDateTime must use format="102" (YYYYMMDD), found format="${inv.issueDateFormat}".`,
        fixHint: 'Set attribute format="102" on DateTimeString and use YYYYMMDD.',
      });
    }
  }

  if (inv.payment.dueDate) {
    const expectedFmt = inv.syntax === 'CII' ? 'YYYYMMDD' : 'YYYY-MM-DD';
    const check = validateCalendarDate(inv.payment.dueDate, expectedFmt);
    if (!check.valid) {
      issues.push({
        ruleId: 'BR-03-FMT',
        btTerm: 'BT-9',
        severity: 'error',
        expected: expectedFmt,
        actual: inv.payment.dueDate,
        message: `Invalid Payment due date "${inv.payment.dueDate}": ${check.reason}`,
        fixHint: `Format BT-9 as a valid calendar date in ${expectedFmt}.`,
      });
    }
  }

  // BR-IBAN-01: IBAN Mod-97 verification
  count++;
  if (inv.payment.iban) {
    const ibanCheck = validateIbanMod97(inv.payment.iban);
    if (!ibanCheck.valid) {
      issues.push({
        ruleId: 'BR-IBAN-01',
        btTerm: 'BT-84',
        severity: 'error',
        expected: 'Valid ISO 13616 IBAN with Mod-97 checksum == 1',
        actual: inv.payment.iban,
        message: `Invalid IBAN "${inv.payment.iban}": ${ibanCheck.reason}`,
        fixHint:
          'Verify the 2 check digits and bank account number in BT-84 (e.g. valid DE test IBAN: DE89370400440532013000).',
      });
    }
  }

  // BR-VAT-01: Seller VAT ID format check (warning)
  count++;
  if (inv.seller.vatId) {
    const normalizedVat = inv.seller.vatId.replace(/\s+/g, '');
    if (!/^[A-Z]{2}[A-Z0-9]{2,12}$/.test(normalizedVat)) {
      issues.push({
        ruleId: 'BR-VAT-01',
        btTerm: 'BT-31',
        severity: 'warning',
        expected: '2-letter country prefix + 2–12 uppercase alphanumeric characters (e.g. DE123456789)',
        actual: inv.seller.vatId,
        message: `Seller VAT ID "${inv.seller.vatId}" does not match standard EU VAT ID format.`,
        fixHint: 'Remove spaces/hyphens and include the 2-letter country prefix (e.g. DE123456789).',
      });
    }
  }

  return count;
}

function runCalculationAndVatRules(inv: ParsedInvoice, issues: ValidationIssue[]): number {
  let count = 0;

  // BR-CO-10: BT-106 == sum(BT-131)
  count++;
  const allLinesValid = inv.lines.length > 0 && inv.lines.every((l) => l.lineNetAmountCents !== null);
  if (allLinesValid && inv.totals.lineExtensionAmountCents !== null) {
    const lineSumCents = inv.lines.reduce((acc, l) => acc + (l.lineNetAmountCents ?? 0), 0);
    if (lineSumCents !== inv.totals.lineExtensionAmountCents) {
      issues.push({
        ruleId: 'BR-CO-10',
        btTerm: 'BT-106',
        severity: 'error',
        expected: formatCents(lineSumCents),
        actual: formatCents(inv.totals.lineExtensionAmountCents),
        message: `Sum of Invoice line net amounts (BT-106 = ${formatCents(inv.totals.lineExtensionAmountCents)}) does not equal sum of line BT-131 (${formatCents(lineSumCents)}).`,
        fixHint: `Change BT-106 (LineTotalAmount / LineExtensionAmount) from ${formatCents(inv.totals.lineExtensionAmountCents)} to ${formatCents(lineSumCents)}.`,
      });
    }
  }

  // BR-CO-13: BT-109 == BT-106 - BT-107 + BT-108
  count++;
  if (
    inv.totals.lineExtensionAmountCents !== null &&
    inv.totals.taxBasisTotalAmountCents !== null
  ) {
    const allowance = inv.totals.allowanceTotalAmountCents ?? 0;
    const charge = inv.totals.chargeTotalAmountCents ?? 0;
    const expectedTaxBasis = inv.totals.lineExtensionAmountCents - allowance + charge;
    if (expectedTaxBasis !== inv.totals.taxBasisTotalAmountCents) {
      issues.push({
        ruleId: 'BR-CO-13',
        btTerm: 'BT-109',
        severity: 'error',
        expected: formatCents(expectedTaxBasis),
        actual: formatCents(inv.totals.taxBasisTotalAmountCents),
        message: `Invoice total without VAT (BT-109 = ${formatCents(inv.totals.taxBasisTotalAmountCents)}) does not equal BT-106 (${formatCents(inv.totals.lineExtensionAmountCents)}) - BT-107 (${formatCents(allowance)}) + BT-108 (${formatCents(charge)}) = ${formatCents(expectedTaxBasis)}.`,
        fixHint: `Change BT-109 (TaxBasisTotalAmount / TaxExclusiveAmount) to ${formatCents(expectedTaxBasis)}.`,
      });
    }
  }

  // BR-CO-18: At least one BG-23 VAT breakdown
  count++;
  if (inv.taxBreakdowns.length === 0) {
    issues.push({
      ruleId: 'BR-CO-18',
      btTerm: 'BG-23',
      severity: 'error',
      expected: 'At least 1 VAT breakdown group (BG-23)',
      actual: '0 VAT breakdown groups',
      message: 'Invoice must contain at least one VAT breakdown group (BG-23).',
      fixHint: 'Add an ApplicableTradeTax (CII) or TaxTotal/TaxSubtotal (UBL) element.',
    });
  }

  // BR-CO-14: BT-110 == sum(BG-23 BT-117)
  count++;
  const allTaxValid =
    inv.taxBreakdowns.length > 0 && inv.taxBreakdowns.every((tb) => tb.taxAmountCents !== null);
  if (allTaxValid) {
    const taxSumCents = inv.taxBreakdowns.reduce((acc, tb) => acc + (tb.taxAmountCents ?? 0), 0);
    const declaredTaxTotalCents = inv.totals.taxTotalAmountCents ?? 0;
    if (inv.totals.taxTotalAmountCents === null && taxSumCents !== 0) {
      issues.push({
        ruleId: 'BR-CO-14',
        btTerm: 'BT-110',
        severity: 'error',
        expected: formatCents(taxSumCents),
        actual: '(missing)',
        message: `Invoice total VAT amount (BT-110) is missing but BG-23 tax sum is ${formatCents(taxSumCents)}.`,
        fixHint: `Add BT-110 (TaxTotalAmount / TaxAmount) with value ${formatCents(taxSumCents)}.`,
      });
    } else if (inv.totals.taxTotalAmountCents !== null && taxSumCents !== declaredTaxTotalCents) {
      issues.push({
        ruleId: 'BR-CO-14',
        btTerm: 'BT-110',
        severity: 'error',
        expected: formatCents(taxSumCents),
        actual: formatCents(declaredTaxTotalCents),
        message: `Invoice total VAT (BT-110 = ${formatCents(declaredTaxTotalCents)}) does not equal sum of BG-23 VAT amounts (${formatCents(taxSumCents)}).`,
        fixHint: `Change BT-110 (TaxTotalAmount / TaxAmount) from ${formatCents(declaredTaxTotalCents)} to ${formatCents(taxSumCents)}.`,
      });
    }
  }

  // BR-CO-15: BT-112 == BT-109 + BT-110
  count++;
  if (inv.totals.taxBasisTotalAmountCents !== null && inv.totals.grandTotalAmountCents !== null) {
    const taxTotal = inv.totals.taxTotalAmountCents ?? 0;
    const expectedGrand = inv.totals.taxBasisTotalAmountCents + taxTotal;
    if (expectedGrand !== inv.totals.grandTotalAmountCents) {
      issues.push({
        ruleId: 'BR-CO-15',
        btTerm: 'BT-112',
        severity: 'error',
        expected: formatCents(expectedGrand),
        actual: formatCents(inv.totals.grandTotalAmountCents),
        message: `Invoice total with VAT (BT-112 = ${formatCents(inv.totals.grandTotalAmountCents)}) does not equal BT-109 (${formatCents(inv.totals.taxBasisTotalAmountCents)}) + BT-110 (${formatCents(taxTotal)}) = ${formatCents(expectedGrand)}.`,
        fixHint: `Change BT-112 (GrandTotalAmount / TaxInclusiveAmount) from ${formatCents(inv.totals.grandTotalAmountCents)} to ${formatCents(expectedGrand)}.`,
      });
    }
  }

  // BR-CO-16: BT-115 == BT-112 - BT-113 + BT-114
  count++;
  if (inv.totals.grandTotalAmountCents !== null && inv.totals.duePayableAmountCents !== null) {
    const prepaid = inv.totals.prepaidAmountCents ?? 0;
    const rounding = inv.totals.roundingAmountCents ?? 0;
    const expectedDue = inv.totals.grandTotalAmountCents - prepaid + rounding;
    if (expectedDue !== inv.totals.duePayableAmountCents) {
      issues.push({
        ruleId: 'BR-CO-16',
        btTerm: 'BT-115',
        severity: 'error',
        expected: formatCents(expectedDue),
        actual: formatCents(inv.totals.duePayableAmountCents),
        message: `Amount due for payment (BT-115 = ${formatCents(inv.totals.duePayableAmountCents)}) does not equal BT-112 (${formatCents(inv.totals.grandTotalAmountCents)}) - BT-113 (${formatCents(prepaid)}) + BT-114 (${formatCents(rounding)}) = ${formatCents(expectedDue)}.`,
        fixHint: `Change BT-115 (DuePayableAmount / PayableAmount) from ${formatCents(inv.totals.duePayableAmountCents)} to ${formatCents(expectedDue)}.`,
      });
    }
  }

  // BR-S-08 & BR-Z-09: Per-category VAT basis and tax calculation checks
  count += 2;

  // Pre-aggregate expected basis per (category, normalizedRate) from lines + document allowances/charges
  const expectedBasisByKey = new Map<string, number>();
  let canVerifyLineBasis = inv.lines.length > 0;
  for (const line of inv.lines) {
    if (!line.taxCategoryCode || line.lineNetAmountCents === null) {
      canVerifyLineBasis = false;
      break;
    }
    const key = `${line.taxCategoryCode.toUpperCase()}|${normalizeRateKey(line.taxRatePercent ?? '0')}`;
    expectedBasisByKey.set(key, (expectedBasisByKey.get(key) ?? 0) + line.lineNetAmountCents);
  }
  if (canVerifyLineBasis) {
    for (const ac of inv.allowancesCharges) {
      if (!ac.taxCategoryCode || ac.amountCents === null) {
        canVerifyLineBasis = false;
        break;
      }
      const key = `${ac.taxCategoryCode.toUpperCase()}|${normalizeRateKey(ac.taxRatePercent ?? '0')}`;
      const delta = ac.isCharge ? ac.amountCents : -ac.amountCents;
      expectedBasisByKey.set(key, (expectedBasisByKey.get(key) ?? 0) + delta);
    }
  }

  inv.taxBreakdowns.forEach((tb, idx) => {
    const loc = `BG-23 #${idx + 1} (${tb.categoryCode ?? '?'} @ ${tb.ratePercent ?? '?'}%)`;
    const cat = tb.categoryCode?.toUpperCase();

    if (cat === 'S') {
      const rateScaled = parseScaledDecimal(tb.ratePercent);
      if (!rateScaled || rateScaled.value <= 0n) {
        issues.push({
          ruleId: 'BR-S-08',
          btTerm: 'BT-119',
          severity: 'error',
          expected: 'VAT rate > 0 for standard-rated category "S"',
          actual: tb.ratePercent ?? '(missing)',
          message: `${loc}: Standard-rated VAT breakdown (category "S") must have a positive VAT rate (BT-119 > 0).`,
          fixHint: 'Set BT-119 to the applicable positive VAT rate (e.g. 19 or 7) or switch category to Z/E/AE if 0%.',
          location: loc,
        });
      }

      if (tb.basisAmountCents === null || tb.taxAmountCents === null) {
        issues.push({
          ruleId: 'BR-S-08',
          btTerm: 'BG-23',
          severity: 'error',
          expected: 'Valid 2-decimal BT-116 (basis) and BT-117 (tax amount)',
          actual: `BT-116=${tb.basisAmountRaw ?? '(missing)'}, BT-117=${tb.taxAmountRaw ?? '(missing)'}`,
          message: `${loc}: Missing or invalid monetary value for BT-116 or BT-117.`,
          fixHint: 'Provide 2-decimal amounts for BasisAmount/TaxableAmount and CalculatedAmount/TaxAmount.',
          location: loc,
        });
        return;
      }

      // Check taxable basis against sum of matching lines +/- allowances/charges
      if (canVerifyLineBasis && tb.ratePercent !== undefined) {
        const key = `S|${normalizeRateKey(tb.ratePercent)}`;
        const expectedBasis = expectedBasisByKey.get(key) ?? 0;
        if (expectedBasis !== tb.basisAmountCents) {
          issues.push({
            ruleId: 'BR-S-08',
            btTerm: 'BT-116',
            severity: 'error',
            expected: formatCents(expectedBasis),
            actual: formatCents(tb.basisAmountCents),
            message: `${loc}: Taxable basis (BT-116 = ${formatCents(tb.basisAmountCents)}) does not match sum of category S @ ${normalizeRateKey(tb.ratePercent)}% lines & document adjustments (${formatCents(expectedBasis)}).`,
            fixHint: `Update BT-116 for S @ ${normalizeRateKey(tb.ratePercent)}% from ${formatCents(tb.basisAmountCents)} to ${formatCents(expectedBasis)}.`,
            location: loc,
          });
        }
      }

      // Check VAT tax calculation: BT-117 == round(BT-116 * BT-119 / 100)
      if (rateScaled && rateScaled.value > 0n && tb.ratePercent !== undefined) {
        const expectedTaxCents = calculateVatCents(tb.basisAmountCents, tb.ratePercent);
        if (expectedTaxCents !== null && expectedTaxCents !== tb.taxAmountCents) {
          issues.push({
            ruleId: 'BR-S-08',
            btTerm: 'BT-117',
            severity: 'error',
            expected: formatCents(expectedTaxCents),
            actual: formatCents(tb.taxAmountCents),
            message: `${loc}: VAT amount (BT-117 = ${formatCents(tb.taxAmountCents)}) does not equal round(${formatCents(tb.basisAmountCents)} × ${tb.ratePercent}% ) = ${formatCents(expectedTaxCents)}.`,
            fixHint: `Change BT-117 from ${formatCents(tb.taxAmountCents)} to ${formatCents(expectedTaxCents)} and update BT-110 / BT-112 / BT-115 accordingly.`,
            location: loc,
          });
        }
      }
    } else if (cat && ZERO_TAX_CATEGORIES.has(cat)) {
      if (tb.taxAmountCents !== null && tb.taxAmountCents !== 0) {
        issues.push({
          ruleId: 'BR-Z-09',
          btTerm: 'BT-117',
          severity: 'error',
          expected: '0.00',
          actual: formatCents(tb.taxAmountCents),
          message: `${loc}: VAT category "${cat}" must have a VAT amount (BT-117) of 0.00.`,
          fixHint: `Set BT-117 to 0.00 for VAT category "${cat}".`,
          location: loc,
        });
      }
      if (tb.ratePercent !== undefined) {
        const rateScaled = parseScaledDecimal(tb.ratePercent);
        if (rateScaled && rateScaled.value !== 0n) {
          issues.push({
            ruleId: 'BR-Z-09',
            btTerm: 'BT-119',
            severity: 'error',
            expected: '0',
            actual: tb.ratePercent,
            message: `${loc}: VAT category "${cat}" must have a VAT rate (BT-119) of 0%.`,
            fixHint: `Set BT-119 to 0 for VAT category "${cat}".`,
            location: loc,
          });
        }
      }
    }
  });

  return count;
}

function runGermanXRechnungRules(inv: ParsedInvoice, issues: ValidationIssue[]): number {
  let count = 0;

  // BR-DE-1: Payment terms (BT-20) or Due date (BT-9)
  count++;
  if (!inv.payment.paymentTerms && !inv.payment.dueDate) {
    issues.push({
      ruleId: 'BR-DE-1',
      btTerm: 'BT-20 / BT-9',
      severity: 'error',
      expected: 'Payment terms (BT-20) or Payment due date (BT-9)',
      actual: '(both missing)',
      message: 'German XRechnung requires Payment terms (BT-20) or Payment due date (BT-9).',
      fixHint: 'Add <ram:Description>Zahlbar innerhalb von 14 Tagen</ram:Description> (CII) or <cbc:DueDate> / <cac:PaymentTerms><cbc:Note> (UBL).',
    });
  }

  // BR-DE-2: Seller Contact (BT-41 name, BT-42 phone, BT-43 email)
  count++;
  const missingContact: string[] = [];
  if (!inv.seller.contact?.name) missingContact.push('BT-41 (Contact Name)');
  if (!inv.seller.contact?.phone) missingContact.push('BT-42 (Telephone)');
  if (!inv.seller.contact?.email) missingContact.push('BT-43 (Email)');
  if (missingContact.length > 0) {
    issues.push({
      ruleId: 'BR-DE-2',
      btTerm: 'BG-6',
      severity: 'error',
      expected: 'Seller contact Name (BT-41), Telephone (BT-42), and Email (BT-43)',
      actual: `Missing: ${missingContact.join(', ')}`,
      message: `German XRechnung requires complete Seller contact details (BG-6). Missing: ${missingContact.join(', ')}.`,
      fixHint: `Add ${missingContact.join(', ')} under SellerTradeParty/DefinedTradeContact (CII) or AccountingSupplierParty/Party/Contact (UBL).`,
    });
  }

  // BR-DE-15: BuyerReference / Leitweg-ID mandatory + format guidance
  count++;
  if (!inv.buyerReference) {
    issues.push({
      ruleId: 'BR-DE-15',
      btTerm: 'BT-10',
      severity: 'error',
      expected: 'Non-empty BuyerReference / Leitweg-ID (e.g. 04011000-12345-03)',
      actual: '(missing)',
      message: 'German XRechnung requires Buyer reference / Leitweg-ID (BT-10).',
      fixHint:
        inv.syntax === 'CII'
          ? 'Add <ram:BuyerReference>04011000-12345-03</ram:BuyerReference> under ApplicableHeaderTradeAgreement.'
          : 'Add <cbc:BuyerReference>04011000-12345-03</cbc:BuyerReference> at the invoice root.',
    });
  } else if (!LEITWEG_ID_REGEX.test(inv.buyerReference)) {
    issues.push({
      ruleId: 'BR-DE-15',
      btTerm: 'BT-10',
      severity: 'warning',
      expected: 'German B2G Leitweg-ID format (e.g. 04011000-12345-03) if billing public authorities',
      actual: inv.buyerReference,
      message: `BuyerReference "${inv.buyerReference}" is present (valid for B2B), but does not match German public-sector Leitweg-ID syntax.`,
      fixHint: 'If invoicing a German public authority (B2G), request their official Leitweg-ID (format: <Grobadressierung>-<Feinadressierung>-<Prüfziffer>).',
    });
  }

  // BR-DE-17: Allowed XRechnung Type Codes
  count++;
  if (inv.typeCode && !XRECHNUNG_TYPE_CODES.has(inv.typeCode)) {
    issues.push({
      ruleId: 'BR-DE-17',
      btTerm: 'BT-3',
      severity: 'error',
      expected: 'One of: 326, 380, 381, 384, 389, 875, 876, 877',
      actual: inv.typeCode,
      message: `Invoice type code "${inv.typeCode}" is not allowed under German XRechnung (BR-DE-17).`,
      fixHint: 'Set BT-3 to 380 (Commercial Invoice) or 381 (Credit Note).',
    });
  }

  // BR-DE-21: Valid XRechnung Specification Identifier
  count++;
  if (
    inv.specificationId &&
    !VALID_XRECHNUNG_SPEC_IDS.includes(inv.specificationId)
  ) {
    issues.push({
      ruleId: 'BR-DE-21',
      btTerm: 'BT-24',
      severity: 'error',
      expected: VALID_XRECHNUNG_SPEC_IDS[0],
      actual: inv.specificationId,
      message: `Specification identifier "${inv.specificationId}" is not an official KoSIT XRechnung 2.x/3.0 URN.`,
      fixHint: `Set BT-24 to "${VALID_XRECHNUNG_SPEC_IDS[0]}".`,
    });
  }

  // BR-DE-23-a: SEPA Credit Transfer (BT-81 = 30 or 58) requires IBAN (BT-84)
  count++;
  if ((inv.payment.meansCode === '30' || inv.payment.meansCode === '58') && !inv.payment.iban) {
    issues.push({
      ruleId: 'BR-DE-23-a',
      btTerm: 'BT-84',
      severity: 'error',
      expected: 'Valid Payee IBAN (BT-84) when BT-81 is 30 or 58',
      actual: '(missing)',
      message: `Payment means code "${inv.payment.meansCode}" (SEPA/Credit transfer) requires Payee IBAN (BT-84) in XRechnung.`,
      fixHint: 'Provide Payee IBAN in BT-84 inside PaymentMeans.',
    });
  }

  return count;
}

function buildResult(
  invoice: ParsedInvoice | null,
  issues: ValidationIssue[],
  germanXRechnungApplied: boolean,
  rulesEvaluated: number
): ValidationResult {
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  return {
    valid: errorCount === 0,
    syntax: invoice?.syntax ?? 'UNKNOWN',
    profile: invoice?.profile ?? 'UNKNOWN',
    germanXRechnungApplied,
    errorCount,
    warningCount,
    rulesEvaluated,
    invoice,
    issues,
  };
}
