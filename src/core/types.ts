export type InvoiceSyntax = 'CII' | 'UBL_INVOICE' | 'UBL_CREDIT_NOTE' | 'UNKNOWN';

export type InvoiceProfile =
  | 'EN16931'
  | 'XRECHNUNG'
  | 'ZUGFERD_EN16931'
  | 'ZUGFERD_EXTENDED'
  | 'FACTURX_EN16931'
  | 'PEPPOL_BIS_3'
  | 'UNKNOWN';

export type ValidationSeverity = 'error' | 'warning';

export type RuleCategory =
  | 'security'
  | 'mandatory'
  | 'calculation'
  | 'vat'
  | 'format'
  | 'german_xrechnung';

export interface RuleDefinition {
  ruleId: string;
  title: string;
  standard: 'EN 16931' | 'XRechnung (BR-DE)' | 'ISO / Format' | 'Security';
  category: RuleCategory;
  btTerms: string[];
  defaultSeverity: ValidationSeverity;
  description: string;
  formula?: string;
  fixGuidance: string;
  ciiPath?: string;
  ublPath?: string;
}

export interface ValidationIssue {
  ruleId: string;
  btTerm: string;
  severity: ValidationSeverity;
  expected: string;
  actual: string;
  message: string;
  fixHint: string;
  location?: string;
}

export interface ContactInfo {
  name?: string; // BT-41
  phone?: string; // BT-42
  email?: string; // BT-43
}

export interface PartyInfo {
  name?: string; // BT-27 / BT-44
  vatId?: string; // BT-31 / BT-48
  taxRegistrationId?: string; // BT-32
  electronicAddress?: string; // BT-34 / BT-49
  electronicAddressScheme?: string;
  street?: string; // BT-35 / BT-50
  city?: string; // BT-37 / BT-52
  postalCode?: string; // BT-38 / BT-53
  countryCode?: string; // BT-40 / BT-55
  contact?: ContactInfo; // BG-6
}

export interface PaymentInfo {
  meansCode?: string; // BT-81
  iban?: string; // BT-84
  bic?: string; // BT-86
  paymentTerms?: string; // BT-20
  dueDate?: string; // BT-9
  dueDateFormat?: string;
}

export interface TaxBreakdown {
  categoryCode?: string; // BT-118
  ratePercent?: string; // BT-119
  basisAmountRaw?: string; // BT-116
  basisAmountCents: number | null;
  taxAmountRaw?: string; // BT-117
  taxAmountCents: number | null;
  exemptionReasonCode?: string; // BT-121
  exemptionReason?: string; // BT-120
}

export interface AllowanceCharge {
  isCharge: boolean; // true = BG-21 charge, false = BG-20 allowance
  amountRaw?: string; // BT-92 / BT-99
  amountCents: number | null;
  taxCategoryCode?: string; // BT-95 / BT-102
  taxRatePercent?: string; // BT-96 / BT-103
  reason?: string; // BT-97 / BT-104
}

export interface InvoiceLine {
  id?: string; // BT-126
  name?: string; // BT-153
  quantityRaw?: string; // BT-129
  unitCode?: string; // BT-130
  netPriceRaw?: string; // BT-146
  lineNetAmountRaw?: string; // BT-131
  lineNetAmountCents: number | null;
  taxCategoryCode?: string; // BT-151
  taxRatePercent?: string; // BT-152
}

export interface InvoiceTotals {
  lineExtensionAmountRaw?: string; // BT-106
  lineExtensionAmountCents: number | null;
  allowanceTotalAmountRaw?: string; // BT-107
  allowanceTotalAmountCents: number | null;
  chargeTotalAmountRaw?: string; // BT-108
  chargeTotalAmountCents: number | null;
  taxBasisTotalAmountRaw?: string; // BT-109
  taxBasisTotalAmountCents: number | null;
  taxTotalAmountRaw?: string; // BT-110
  taxTotalAmountCents: number | null;
  taxTotalCurrency?: string;
  grandTotalAmountRaw?: string; // BT-112
  grandTotalAmountCents: number | null;
  prepaidAmountRaw?: string; // BT-113
  prepaidAmountCents: number | null;
  roundingAmountRaw?: string; // BT-114
  roundingAmountCents: number | null;
  duePayableAmountRaw?: string; // BT-115
  duePayableAmountCents: number | null;
}

export interface ParsedInvoice {
  syntax: InvoiceSyntax;
  profile: InvoiceProfile;
  specificationId?: string; // BT-24
  businessProcessId?: string; // BT-23
  invoiceNumber?: string; // BT-1
  issueDate?: string; // BT-2
  issueDateFormat?: string;
  typeCode?: string; // BT-3
  currencyCode?: string; // BT-5
  buyerReference?: string; // BT-10
  seller: PartyInfo;
  buyer: PartyInfo;
  payment: PaymentInfo;
  totals: InvoiceTotals;
  taxBreakdowns: TaxBreakdown[]; // BG-23
  allowancesCharges: AllowanceCharge[]; // BG-20 / BG-21
  lines: InvoiceLine[]; // BG-25
}

export interface ValidationOptions {
  /** Force German XRechnung (BR-DE-*) rules even when BT-24 does not declare an XRechnung URN */
  germanXRechnung?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  syntax: InvoiceSyntax;
  profile: InvoiceProfile;
  germanXRechnungApplied: boolean;
  errorCount: number;
  warningCount: number;
  rulesEvaluated: number;
  invoice: ParsedInvoice | null;
  issues: ValidationIssue[];
}

export interface GenerateInvoiceLineInput {
  id?: string;
  name: string;
  quantity: number | string;
  unitCode?: string;
  netPrice: number | string;
  /** Optional explicit line net amount; if omitted, deterministically computed as round(quantity * netPrice) in integer cents */
  lineNetAmount?: number | string;
  taxCategoryCode?: string;
  taxRatePercent: number | string;
}

export interface GenerateAllowanceChargeInput {
  isCharge: boolean;
  amount: number | string;
  taxCategoryCode?: string;
  taxRatePercent: number | string;
  reason?: string;
}

export interface GenerateInvoiceInput {
  profile?: 'zugferd_en16931' | 'xrechnung_3_0';
  invoiceNumber: string;
  /** YYYY-MM-DD or YYYYMMDD */
  issueDate: string;
  typeCode?: string;
  currencyCode?: string;
  buyerReference?: string;
  seller: {
    name: string;
    vatId?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    countryCode: string;
    electronicAddress?: string;
    electronicAddressScheme?: string;
    contact?: {
      name?: string;
      phone?: string;
      email?: string;
    };
  };
  buyer: {
    name: string;
    vatId?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    countryCode: string;
    electronicAddress?: string;
    electronicAddressScheme?: string;
  };
  payment?: {
    meansCode?: string;
    iban?: string;
    bic?: string;
    paymentTerms?: string;
    /** YYYY-MM-DD or YYYYMMDD */
    dueDate?: string;
  };
  prepaidAmount?: number | string;
  allowancesCharges?: GenerateAllowanceChargeInput[];
  lines: GenerateInvoiceLineInput[];
}

export interface GenerateInvoiceResult {
  xml: string;
  totals: {
    lineExtensionAmount: string;
    allowanceTotalAmount: string;
    chargeTotalAmount: string;
    taxBasisTotalAmount: string;
    taxTotalAmount: string;
    grandTotalAmount: string;
    prepaidAmount: string;
    duePayableAmount: string;
  };
  validation: ValidationResult;
}
