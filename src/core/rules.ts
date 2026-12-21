import type { RuleCategory, RuleDefinition } from './types.js';

/**
 * Authoritative catalog of deterministic EN 16931, German XRechnung (BR-DE-*),
 * ISO format, and XML security rules implemented by FacturCheck.
 * Shared across the Validator Engine, Web Rule Explorer, and MCP `explain_en16931_rule` tool.
 */
export const RULE_CATALOG: readonly RuleDefinition[] = [
  {
    ruleId: 'SEC-XXE-01',
    title: 'XML External Entity (XXE) & DTD Prohibition',
    standard: 'Security',
    category: 'security',
    btTerms: ['XML'],
    defaultSeverity: 'error',
    description:
      'Rejects <!DOCTYPE>, <!ENTITY>, inline DTD declarations, and undeclared custom entity references to prevent XXE file disclosure and Billion Laughs DoS attacks.',
    fixGuidance:
      'Remove all <!DOCTYPE ...> and <!ENTITY ...> declarations and replace any custom entities with literal UTF-8 text or standard XML entities (&amp;, &lt;, &gt;, &quot;, &apos;).',
  },
  {
    ruleId: 'XML-01',
    title: 'Well-Formed XML & Recognized EN 16931 Root Element',
    standard: 'EN 16931',
    category: 'format',
    btTerms: ['SYNTAX'],
    defaultSeverity: 'error',
    description:
      'Document must be well-formed XML with root local name CrossIndustryInvoice (UN/CEFACT CII), Invoice (OASIS UBL 2.1), or CreditNote (OASIS UBL 2.1).',
    fixGuidance:
      'Ensure valid XML syntax and use rsm:CrossIndustryInvoice (ZUGFeRD / Factur-X) or ubl:Invoice / cn:CreditNote (XRechnung UBL / Peppol BIS 3.0).',
  },
  {
    ruleId: 'BR-01',
    title: 'Specification Identifier Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-24'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have a Specification identifier (BT-24) declaring the EN 16931 or CIUS profile.',
    fixGuidance:
      'Set BT-24 to urn:cen.eu:en16931:2017 (ZUGFeRD 2.3 / Factur-X 1.07 EN16931) or urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0 (XRechnung 3.0).',
    ciiPath: 'ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID',
    ublPath: 'CustomizationID',
  },
  {
    ruleId: 'BR-02',
    title: 'Invoice Number Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-1'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have an Invoice number (BT-1) uniquely identifying the invoice.',
    fixGuidance: 'Populate a non-empty invoice identifier in BT-1 (e.g. "RE-2026-0001").',
    ciiPath: 'ExchangedDocument/ID',
    ublPath: 'ID',
  },
  {
    ruleId: 'BR-03',
    title: 'Invoice Issue Date Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-2'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have an Invoice issue date (BT-2).',
    fixGuidance: 'Provide a valid issue date in BT-2 (YYYYMMDD with format="102" in CII, or YYYY-MM-DD in UBL).',
    ciiPath: 'ExchangedDocument/IssueDateTime/DateTimeString',
    ublPath: 'IssueDate',
  },
  {
    ruleId: 'BR-03-FMT',
    title: 'Valid Calendar Date Format',
    standard: 'ISO / Format',
    category: 'format',
    btTerms: ['BT-2', 'BT-9'],
    defaultSeverity: 'error',
    description:
      'Dates must match syntax formatting (CII format="102" YYYYMMDD; UBL YYYY-MM-DD) and represent real calendar dates.',
    fixGuidance: 'Use YYYYMMDD with attribute format="102" in CII or ISO YYYY-MM-DD in UBL, and verify valid month/day.',
  },
  {
    ruleId: 'BR-04',
    title: 'Invoice Type Code Mandatory & Valid UNTDID 1001',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-3'],
    defaultSeverity: 'error',
    description:
      'An Invoice shall have an Invoice type code (BT-3) from the EN 16931 subset of UNTDID 1001 (e.g. 380 Commercial Invoice, 381 Credit Note, 384 Corrected Invoice, 389 Self-billed Invoice).',
    fixGuidance: 'Set BT-3 to a valid UNTDID 1001 code such as 380 (Commercial Invoice) or 381 (Credit Note).',
    ciiPath: 'ExchangedDocument/TypeCode',
    ublPath: 'InvoiceTypeCode | CreditNoteTypeCode',
  },
  {
    ruleId: 'BR-05',
    title: 'Invoice Currency Code Mandatory & Valid ISO 4217',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-5'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have an Invoice currency code (BT-5) conforming to ISO 4217 3-letter currency codes.',
    fixGuidance: 'Set BT-5 to a valid 3-letter uppercase ISO 4217 code such as EUR, CHF, GBP, or USD.',
    ciiPath: 'SupplyChainTradeTransaction/ApplicableHeaderTradeSettlement/InvoiceCurrencyCode',
    ublPath: 'DocumentCurrencyCode',
  },
  {
    ruleId: 'BR-06',
    title: 'Seller Name Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-27'],
    defaultSeverity: 'error',
    description: 'An Invoice shall contain the Seller name (BT-27).',
    fixGuidance: 'Populate SellerTradeParty/Name (CII) or AccountingSupplierParty/Party/PartyLegalEntity/RegistrationName (UBL).',
    ciiPath: 'ApplicableHeaderTradeAgreement/SellerTradeParty/Name',
    ublPath: 'AccountingSupplierParty/Party/PartyLegalEntity/RegistrationName',
  },
  {
    ruleId: 'BR-07',
    title: 'Buyer Name Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-44'],
    defaultSeverity: 'error',
    description: 'An Invoice shall contain the Buyer name (BT-44).',
    fixGuidance: 'Populate BuyerTradeParty/Name (CII) or AccountingCustomerParty/Party/PartyLegalEntity/RegistrationName (UBL).',
    ciiPath: 'ApplicableHeaderTradeAgreement/BuyerTradeParty/Name',
    ublPath: 'AccountingCustomerParty/Party/PartyLegalEntity/RegistrationName',
  },
  {
    ruleId: 'BR-08',
    title: 'Seller Postal Address Country Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BG-5', 'BT-40'],
    defaultSeverity: 'error',
    description: 'An Invoice shall contain the Seller postal address (BG-5) including Seller country code (BT-40).',
    fixGuidance: 'Add an ISO 3166-1 alpha-2 country code (e.g. DE, FR, NL) to the Seller postal address.',
    ciiPath: 'SellerTradeParty/PostalTradeAddress/CountryID',
    ublPath: 'AccountingSupplierParty/Party/PostalAddress/Country/IdentificationCode',
  },
  {
    ruleId: 'BR-09',
    title: 'Seller Country Code Valid ISO 3166-1 Alpha-2',
    standard: 'EN 16931',
    category: 'format',
    btTerms: ['BT-40'],
    defaultSeverity: 'error',
    description: 'Seller country code (BT-40) must be a valid 2-letter uppercase ISO 3166-1 alpha-2 country code.',
    fixGuidance: 'Use an official 2-letter ISO country code such as DE, FR, AT, BE, IT, ES, or NL.',
  },
  {
    ruleId: 'BR-10',
    title: 'Buyer Postal Address Country Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BG-8', 'BT-55'],
    defaultSeverity: 'error',
    description: 'An Invoice shall contain the Buyer postal address (BG-8) including Buyer country code (BT-55).',
    fixGuidance: 'Add an ISO 3166-1 alpha-2 country code (e.g. DE, FR) to the Buyer postal address.',
    ciiPath: 'BuyerTradeParty/PostalTradeAddress/CountryID',
    ublPath: 'AccountingCustomerParty/Party/PostalAddress/Country/IdentificationCode',
  },
  {
    ruleId: 'BR-11',
    title: 'Buyer Country Code Valid ISO 3166-1 Alpha-2',
    standard: 'EN 16931',
    category: 'format',
    btTerms: ['BT-55'],
    defaultSeverity: 'error',
    description: 'Buyer country code (BT-55) must be a valid 2-letter uppercase ISO 3166-1 alpha-2 country code.',
    fixGuidance: 'Use an official 2-letter ISO country code such as DE, FR, AT, or NL.',
  },
  {
    ruleId: 'BR-12',
    title: 'Sum of Invoice Line Net Amounts Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-106'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have the Sum of Invoice line net amount (BT-106) with max 2 decimal places.',
    fixGuidance: 'Set BT-106 (LineTotalAmount / LineExtensionAmount) to the exact sum of all line net amounts (BT-131).',
  },
  {
    ruleId: 'BR-13',
    title: 'Invoice Total Without VAT Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-109'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have the Invoice total amount without VAT (BT-109) with max 2 decimal places.',
    fixGuidance: 'Set BT-109 (TaxBasisTotalAmount / TaxExclusiveAmount) to BT-106 - BT-107 + BT-108.',
  },
  {
    ruleId: 'BR-14',
    title: 'Invoice Total With VAT Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-112'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have the Invoice total amount with VAT (BT-112) with max 2 decimal places.',
    fixGuidance: 'Set BT-112 (GrandTotalAmount / TaxInclusiveAmount) to BT-109 + BT-110.',
  },
  {
    ruleId: 'BR-15',
    title: 'Amount Due for Payment Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BT-115'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have the Amount due for payment (BT-115) with max 2 decimal places.',
    fixGuidance: 'Set BT-115 (DuePayableAmount / PayableAmount) to BT-112 - BT-113 + BT-114.',
  },
  {
    ruleId: 'BR-16',
    title: 'At Least One Invoice Line Mandatory',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BG-25'],
    defaultSeverity: 'error',
    description: 'An Invoice shall have at least one Invoice line (BG-25).',
    fixGuidance: 'Add at least one IncludedSupplyChainTradeLineItem (CII) or InvoiceLine/CreditNoteLine (UBL).',
  },
  {
    ruleId: 'BR-21',
    title: 'Invoice Line Mandatory Fields Completeness',
    standard: 'EN 16931',
    category: 'mandatory',
    btTerms: ['BG-25', 'BT-126', 'BT-129', 'BT-130', 'BT-131', 'BT-146', 'BT-153'],
    defaultSeverity: 'error',
    description:
      'Every Invoice line (BG-25) must contain line ID (BT-126), item name (BT-153), invoiced quantity (BT-129) with unit code (BT-130), item net price (BT-146), and line net amount (BT-131).',
    fixGuidance: 'Ensure every line item includes ID, Name, Quantity + unitCode (e.g. C62, HUR, DAY), Net Price, and 2-decimal Line Net Amount.',
  },
  {
    ruleId: 'BR-CO-10',
    title: 'Sum of Line Net Amounts Equals BT-106',
    standard: 'EN 16931',
    category: 'calculation',
    btTerms: ['BT-106', 'BT-131'],
    defaultSeverity: 'error',
    description: 'Sum of Invoice line net amount (BT-106) shall equal the exact sum of all Invoice line net amounts (BT-131).',
    formula: 'BT-106 = Σ(BT-131)',
    fixGuidance: 'Recalculate BT-106 in integer cents as the exact sum of every line item BT-131.',
  },
  {
    ruleId: 'BR-CO-13',
    title: 'Invoice Total Without VAT Reconciliation',
    standard: 'EN 16931',
    category: 'calculation',
    btTerms: ['BT-109', 'BT-106', 'BT-107', 'BT-108'],
    defaultSeverity: 'error',
    description:
      'Invoice total amount without VAT (BT-109) shall equal Sum of line net amounts (BT-106) minus document allowances (BT-107) plus document charges (BT-108).',
    formula: 'BT-109 = BT-106 - BT-107 + BT-108',
    fixGuidance: 'Update BT-109 to equal BT-106 - BT-107 + BT-108 (treat omitted BT-107/BT-108 as 0.00).',
  },
  {
    ruleId: 'BR-CO-14',
    title: 'Invoice Total VAT Reconciliation',
    standard: 'EN 16931',
    category: 'calculation',
    btTerms: ['BT-110', 'BT-117'],
    defaultSeverity: 'error',
    description: 'Invoice total VAT amount (BT-110) shall equal the exact sum of all VAT category tax amounts (BT-117) in BG-23.',
    formula: 'BT-110 = Σ(BT-117)',
    fixGuidance: 'Set BT-110 (TaxTotalAmount / TaxAmount) to the exact sum of all BG-23 tax amounts (BT-117).',
  },
  {
    ruleId: 'BR-CO-15',
    title: 'Invoice Total With VAT Reconciliation',
    standard: 'EN 16931',
    category: 'calculation',
    btTerms: ['BT-112', 'BT-109', 'BT-110'],
    defaultSeverity: 'error',
    description: 'Invoice total amount with VAT (BT-112) shall equal Invoice total without VAT (BT-109) plus Invoice total VAT amount (BT-110).',
    formula: 'BT-112 = BT-109 + BT-110',
    fixGuidance: 'Update BT-112 (GrandTotalAmount / TaxInclusiveAmount) to BT-109 + BT-110.',
  },
  {
    ruleId: 'BR-CO-16',
    title: 'Amount Due for Payment Reconciliation',
    standard: 'EN 16931',
    category: 'calculation',
    btTerms: ['BT-115', 'BT-112', 'BT-113', 'BT-114'],
    defaultSeverity: 'error',
    description:
      'Amount due for payment (BT-115) shall equal Invoice total with VAT (BT-112) minus Paid amount (BT-113) plus Rounding amount (BT-114).',
    formula: 'BT-115 = BT-112 - BT-113 + BT-114',
    fixGuidance: 'Update BT-115 (DuePayableAmount / PayableAmount) to BT-112 - BT-113 + BT-114.',
  },
  {
    ruleId: 'BR-CO-18',
    title: 'At Least One VAT Breakdown Mandatory',
    standard: 'EN 16931',
    category: 'vat',
    btTerms: ['BG-23'],
    defaultSeverity: 'error',
    description: 'An Invoice shall at least have one VAT breakdown group (BG-23).',
    fixGuidance: 'Add at least one ApplicableTradeTax (CII) or TaxTotal/TaxSubtotal (UBL) summarizing taxable basis and VAT.',
  },
  {
    ruleId: 'BR-S-08',
    title: 'Standard-Rated VAT Basis & Tax Arithmetic',
    standard: 'EN 16931',
    category: 'vat',
    btTerms: ['BG-23', 'BT-116', 'BT-117', 'BT-118', 'BT-119'],
    defaultSeverity: 'error',
    description:
      'For each standard-rated (category "S") VAT breakdown, rate (BT-119) must be > 0, taxable amount (BT-116) must equal the sum of matching line net amounts plus charges minus allowances, and tax amount (BT-117) must equal round(BT-116 × BT-119 / 100).',
    formula: 'BT-117 = round(BT-116 × BT-119 / 100)',
    fixGuidance: 'Recompute BG-23 BT-116 from line items with the same VAT rate, then compute BT-117 with exact half-away-from-zero cent rounding.',
  },
  {
    ruleId: 'BR-Z-09',
    title: 'Zero/Exempt/Reverse-Charge VAT Amount Must Be Zero',
    standard: 'EN 16931',
    category: 'vat',
    btTerms: ['BG-23', 'BT-117', 'BT-118', 'BT-119'],
    defaultSeverity: 'error',
    description:
      'For VAT categories Z (Zero-rated), E (Exempt), AE (Reverse charge), K (Intra-EU), G (Export), and O (Outside scope), VAT tax amount (BT-117) must be 0.00 and rate (BT-119) must be 0 (or omitted for O).',
    formula: 'BT-117 = 0.00',
    fixGuidance: 'Set BT-117 to 0.00 and BT-119 to 0 for non-standard zero/exempt VAT categories.',
  },
  {
    ruleId: 'BR-IBAN-01',
    title: 'IBAN Structure & ISO 13616 Mod-97 Checksum',
    standard: 'ISO / Format',
    category: 'format',
    btTerms: ['BT-84'],
    defaultSeverity: 'error',
    description:
      'When Payment account identifier IBAN (BT-84) is supplied, it must conform to ISO 13616 country length and pass the Mod-97 checksum (remainder == 1).',
    formula: 'int(rearranged_IBAN) mod 97 = 1',
    fixGuidance: 'Verify the 2 check digits and account digits of the IBAN in BT-84 without typos.',
  },
  {
    ruleId: 'BR-VAT-01',
    title: 'Seller VAT Identifier Format Check',
    standard: 'ISO / Format',
    category: 'format',
    btTerms: ['BT-31'],
    defaultSeverity: 'warning',
    description: 'When Seller VAT identifier (BT-31) is present, it should start with a 2-letter country prefix followed by 2–12 alphanumeric characters.',
    fixGuidance: 'Format Seller VAT ID with country prefix and no spaces, e.g. DE123456789 or FR12345678901.',
  },
  {
    ruleId: 'BR-DE-1',
    title: 'German XRechnung Payment Terms or Due Date Mandatory',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BT-20', 'BT-9'],
    defaultSeverity: 'error',
    description:
      'An XRechnung invoice must provide either Payment terms (BT-20) or Payment due date (BT-9) (or payment instruction note).',
    fixGuidance: 'Add Payment terms (BT-20, e.g. "Zahlbar innerhalb von 14 Tagen netto") and/or a Due date (BT-9).',
  },
  {
    ruleId: 'BR-DE-2',
    title: 'German XRechnung Seller Contact Details Mandatory',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BG-6', 'BT-41', 'BT-42', 'BT-43'],
    defaultSeverity: 'error',
    description:
      'XRechnung requires Seller contact (BG-6) to include all three elements: Contact point name (BT-41), Telephone number (BT-42), and Email address (BT-43).',
    fixGuidance: 'Populate Seller contact Name (BT-41), Telephone (BT-42), and Email (BT-43) inside DefinedTradeContact (CII) or Contact (UBL).',
  },
  {
    ruleId: 'BR-DE-15',
    title: 'German XRechnung Buyer Reference / Leitweg-ID Mandatory',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BT-10'],
    defaultSeverity: 'error',
    description:
      'XRechnung mandates the Buyer reference (BT-10). For German public-sector (B2G) recipients this must be the official Leitweg-ID.',
    fixGuidance: 'Provide BuyerReference (BT-10), e.g. Leitweg-ID "04011000-12345-03" for German public contracting authorities or an agreed buyer routing reference.',
  },
  {
    ruleId: 'BR-DE-17',
    title: 'German XRechnung Allowed Invoice Type Codes',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BT-3'],
    defaultSeverity: 'error',
    description:
      'XRechnung restricts Invoice type code (BT-3) to: 326, 380, 384, 389, 381, 875, 876, 877.',
    fixGuidance: 'Set BT-3 to one of the XRechnung-permitted codes (typically 380 for invoice or 381 for credit note).',
  },
  {
    ruleId: 'BR-DE-21',
    title: 'German XRechnung Specification Identifier Compliance',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BT-24'],
    defaultSeverity: 'error',
    description:
      'Specification identifier (BT-24) must declare an official KoSIT XRechnung 2.x or 3.0 URN.',
    fixGuidance:
      'Set BT-24 to "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0".',
  },
  {
    ruleId: 'BR-DE-23-a',
    title: 'German XRechnung SEPA Credit Transfer Requires IBAN',
    standard: 'XRechnung (BR-DE)',
    category: 'german_xrechnung',
    btTerms: ['BT-81', 'BT-84'],
    defaultSeverity: 'error',
    description:
      'When Payment means type code (BT-81) is 30 (Credit transfer) or 58 (SEPA credit transfer), a valid IBAN (BT-84) must be supplied.',
    fixGuidance: 'Add Payee IBAN (BT-84) inside PaymentMeans when BT-81 is 30 or 58.',
  },
];

const RULE_MAP = new Map<string, RuleDefinition>(
  RULE_CATALOG.map((r) => [r.ruleId.toUpperCase(), r])
);

export function getRuleDefinition(ruleId: string): RuleDefinition | undefined {
  return RULE_MAP.get(ruleId.trim().toUpperCase());
}

export function searchRules(params: {
  ruleId?: string;
  query?: string;
  category?: RuleCategory | 'all';
}): RuleDefinition[] {
  if (params.ruleId) {
    const exact = getRuleDefinition(params.ruleId);
    if (exact) return [exact];
    const upper = params.ruleId.trim().toUpperCase();
    return RULE_CATALOG.filter((r) => r.ruleId.toUpperCase().includes(upper));
  }

  let list = [...RULE_CATALOG];
  if (params.category && params.category !== 'all') {
    list = list.filter((r) => r.category === params.category);
  }
  if (params.query && params.query.trim()) {
    const q = params.query.trim().toLowerCase();
    list = list.filter(
      (r) =>
        r.ruleId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.btTerms.some((bt) => bt.toLowerCase().includes(q)) ||
        r.fixGuidance.toLowerCase().includes(q)
    );
  }
  return list;
}
