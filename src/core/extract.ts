import { parseMonetaryCents } from './money.js';
import type {
  AllowanceCharge,
  InvoiceLine,
  InvoiceProfile,
  InvoiceSyntax,
  ParsedInvoice,
  PartyInfo,
  PaymentInfo,
  TaxBreakdown,
} from './types.js';
import {
  findByPath,
  findChild,
  findChildren,
  getTextByPath,
  type XmlElement,
} from './xmlParser.js';

export function detectSyntax(root: XmlElement): InvoiceSyntax {
  switch (root.localName) {
    case 'CrossIndustryInvoice':
      return 'CII';
    case 'Invoice':
      return 'UBL_INVOICE';
    case 'CreditNote':
      return 'UBL_CREDIT_NOTE';
    default:
      return 'UNKNOWN';
  }
}

export function detectProfile(specId: string | undefined, syntax: InvoiceSyntax): InvoiceProfile {
  if (!specId) return 'UNKNOWN';
  const lower = specId.toLowerCase();
  if (lower.includes('xrechnung')) return 'XRECHNUNG';
  if (lower.includes('peppol')) return 'PEPPOL_BIS_3';
  if (lower.includes('extended') && (lower.includes('zugferd') || lower.includes('factur-x'))) {
    return 'ZUGFERD_EXTENDED';
  }
  if (lower.includes('factur-x')) return 'FACTURX_EN16931';
  if (lower.includes('zugferd')) return 'ZUGFERD_EN16931';
  if (lower === 'urn:cen.eu:en16931:2017' || lower.startsWith('urn:cen.eu:en16931:2017#')) {
    return syntax === 'CII' ? 'ZUGFERD_EN16931' : 'EN16931';
  }
  return 'UNKNOWN';
}

function extractCiiParty(partyEl: XmlElement | undefined): PartyInfo {
  if (!partyEl) return {};
  const taxRegs = findChildren(partyEl, 'SpecifiedTaxRegistration');
  let vatId: string | undefined;
  let taxRegistrationId: string | undefined;
  for (const tr of taxRegs) {
    const idEl = findChild(tr, 'ID');
    const val = idEl?.text.trim();
    if (!val) continue;
    const scheme = idEl?.attributes.schemeID?.toUpperCase();
    if (scheme === 'VA' || (!scheme && !vatId)) {
      vatId = val;
    } else if (scheme === 'FC') {
      taxRegistrationId = val;
    }
  }

  const postal = findChild(partyEl, 'PostalTradeAddress');
  const contactEl = findChild(partyEl, 'DefinedTradeContact');
  const uriEl = findByPath(partyEl, ['URIUniversalCommunication', 'URIID']);

  const contactName =
    getTextByPath(contactEl, ['PersonName']) ?? getTextByPath(contactEl, ['DepartmentName']);
  const contactPhone = getTextByPath(contactEl, ['TelephoneUniversalCommunication', 'CompleteNumber']);
  const contactEmail = getTextByPath(contactEl, ['EmailURIUniversalCommunication', 'URIID']);

  return {
    name: getTextByPath(partyEl, ['Name']),
    vatId,
    taxRegistrationId,
    electronicAddress: uriEl?.text.trim() || undefined,
    electronicAddressScheme: uriEl?.attributes.schemeID,
    street: getTextByPath(postal, ['LineOne']),
    city: getTextByPath(postal, ['CityName']),
    postalCode: getTextByPath(postal, ['PostcodeCode']),
    countryCode: getTextByPath(postal, ['CountryID']),
    contact:
      contactName || contactPhone || contactEmail
        ? { name: contactName, phone: contactPhone, email: contactEmail }
        : undefined,
  };
}

function extractCiiInvoice(root: XmlElement): ParsedInvoice {
  const ctx = findChild(root, 'ExchangedDocumentContext');
  const doc = findChild(root, 'ExchangedDocument');
  const tx = findChild(root, 'SupplyChainTradeTransaction');
  const agreement = findChild(tx, 'ApplicableHeaderTradeAgreement');
  const settlement = findChild(tx, 'ApplicableHeaderTradeSettlement');

  const specificationId = getTextByPath(ctx, ['GuidelineSpecifiedDocumentContextParameter', 'ID']);
  const businessProcessId = getTextByPath(ctx, ['BusinessProcessSpecifiedDocumentContextParameter', 'ID']);
  const issueDateNode = findByPath(doc, ['IssueDateTime', 'DateTimeString']);

  const seller = extractCiiParty(findChild(agreement, 'SellerTradeParty'));
  const buyer = extractCiiParty(findChild(agreement, 'BuyerTradeParty'));

  // Payment
  const paymentMeansEl = findChild(settlement, 'SpecifiedTradeSettlementPaymentMeans');
  const paymentTermsEl = findChild(settlement, 'SpecifiedTradePaymentTerms');
  const dueDateNode = findByPath(paymentTermsEl, ['DueDateDateTime', 'DateTimeString']);
  const payment: PaymentInfo = {
    meansCode: getTextByPath(paymentMeansEl, ['TypeCode']),
    iban: getTextByPath(paymentMeansEl, ['PayeePartyCreditorFinancialAccount', 'IBANID']),
    bic: getTextByPath(paymentMeansEl, ['PayeeSpecifiedCreditorFinancialInstitution', 'BICID']),
    paymentTerms: getTextByPath(paymentTermsEl, ['Description']),
    dueDate: dueDateNode?.text.trim() || undefined,
    dueDateFormat: dueDateNode?.attributes.format,
  };

  // Tax breakdowns (BG-23)
  const taxBreakdowns: TaxBreakdown[] = findChildren(settlement, 'ApplicableTradeTax').map((taxEl) => {
    const basisRaw = getTextByPath(taxEl, ['BasisAmount']);
    const taxRaw = getTextByPath(taxEl, ['CalculatedAmount']);
    return {
      categoryCode: getTextByPath(taxEl, ['CategoryCode']),
      ratePercent: getTextByPath(taxEl, ['RateApplicablePercent']),
      basisAmountRaw: basisRaw,
      basisAmountCents: parseMonetaryCents(basisRaw),
      taxAmountRaw: taxRaw,
      taxAmountCents: parseMonetaryCents(taxRaw),
      exemptionReasonCode: getTextByPath(taxEl, ['ExemptionReasonCode']),
      exemptionReason: getTextByPath(taxEl, ['ExemptionReason']),
    };
  });

  // Document-level Allowances / Charges (BG-20 / BG-21)
  const allowancesCharges: AllowanceCharge[] = findChildren(
    settlement,
    'SpecifiedTradeAllowanceCharge'
  ).map((acEl) => {
    const indicator = getTextByPath(acEl, ['ChargeIndicator', 'Indicator'])?.toLowerCase();
    const amountRaw = getTextByPath(acEl, ['ActualAmount']);
    const catTax = findChild(acEl, 'CategoryTradeTax');
    return {
      isCharge: indicator === 'true',
      amountRaw,
      amountCents: parseMonetaryCents(amountRaw),
      taxCategoryCode: getTextByPath(catTax, ['CategoryCode']),
      taxRatePercent: getTextByPath(catTax, ['RateApplicablePercent']),
      reason: getTextByPath(acEl, ['Reason']),
    };
  });

  // Totals
  const currencyCode = getTextByPath(settlement, ['InvoiceCurrencyCode']);
  const sumEl = findChild(settlement, 'SpecifiedTradeSettlementHeaderMonetarySummation');

  // EN 16931 allows multiple TaxTotalAmount elements (invoice currency + tax accounting currency); pick invoice currency match first
  const taxTotalNodes = findChildren(sumEl, 'TaxTotalAmount');
  const matchingTaxTotal =
    taxTotalNodes.find((n) => !n.attributes.currencyID || n.attributes.currencyID === currencyCode) ??
    taxTotalNodes[0];

  const lineExtRaw = getTextByPath(sumEl, ['LineTotalAmount']);
  const allowRaw = getTextByPath(sumEl, ['AllowanceTotalAmount']);
  const chargeRaw = getTextByPath(sumEl, ['ChargeTotalAmount']);
  const taxBasisRaw = getTextByPath(sumEl, ['TaxBasisTotalAmount']);
  const taxTotalRaw = matchingTaxTotal?.text.trim() || undefined;
  const grandTotalRaw = getTextByPath(sumEl, ['GrandTotalAmount']);
  const prepaidRaw = getTextByPath(sumEl, ['TotalPrepaidAmount']);
  const roundingRaw = getTextByPath(sumEl, ['RoundingAmount']);
  const duePayableRaw = getTextByPath(sumEl, ['DuePayableAmount']);

  // Lines (BG-25)
  const lines: InvoiceLine[] = findChildren(tx, 'IncludedSupplyChainTradeLineItem').map((lineEl) => {
    const qtyEl = findByPath(lineEl, ['SpecifiedLineTradeDelivery', 'BilledQuantity']);
    const lineSettlement = findChild(lineEl, 'SpecifiedLineTradeSettlement');
    const lineTax = findChild(lineSettlement, 'ApplicableTradeTax');
    const lineNetRaw = getTextByPath(lineSettlement, [
      'SpecifiedTradeSettlementLineMonetarySummation',
      'LineTotalAmount',
    ]);
    return {
      id: getTextByPath(lineEl, ['AssociatedDocumentLineDocument', 'LineID']),
      name: getTextByPath(lineEl, ['SpecifiedTradeProduct', 'Name']),
      quantityRaw: qtyEl?.text.trim() || undefined,
      unitCode: qtyEl?.attributes.unitCode,
      netPriceRaw: getTextByPath(lineEl, [
        'SpecifiedLineTradeAgreement',
        'NetPriceProductTradePrice',
        'ChargeAmount',
      ]),
      lineNetAmountRaw: lineNetRaw,
      lineNetAmountCents: parseMonetaryCents(lineNetRaw),
      taxCategoryCode: getTextByPath(lineTax, ['CategoryCode']),
      taxRatePercent: getTextByPath(lineTax, ['RateApplicablePercent']),
    };
  });

  return {
    syntax: 'CII',
    profile: detectProfile(specificationId, 'CII'),
    specificationId,
    businessProcessId,
    invoiceNumber: getTextByPath(doc, ['ID']),
    issueDate: issueDateNode?.text.trim() || undefined,
    issueDateFormat: issueDateNode?.attributes.format,
    typeCode: getTextByPath(doc, ['TypeCode']),
    currencyCode,
    buyerReference: getTextByPath(agreement, ['BuyerReference']),
    seller,
    buyer,
    payment,
    totals: {
      lineExtensionAmountRaw: lineExtRaw,
      lineExtensionAmountCents: parseMonetaryCents(lineExtRaw),
      allowanceTotalAmountRaw: allowRaw,
      allowanceTotalAmountCents: parseMonetaryCents(allowRaw),
      chargeTotalAmountRaw: chargeRaw,
      chargeTotalAmountCents: parseMonetaryCents(chargeRaw),
      taxBasisTotalAmountRaw: taxBasisRaw,
      taxBasisTotalAmountCents: parseMonetaryCents(taxBasisRaw),
      taxTotalAmountRaw: taxTotalRaw,
      taxTotalAmountCents: parseMonetaryCents(taxTotalRaw),
      taxTotalCurrency: matchingTaxTotal?.attributes.currencyID,
      grandTotalAmountRaw: grandTotalRaw,
      grandTotalAmountCents: parseMonetaryCents(grandTotalRaw),
      prepaidAmountRaw: prepaidRaw,
      prepaidAmountCents: parseMonetaryCents(prepaidRaw),
      roundingAmountRaw: roundingRaw,
      roundingAmountCents: parseMonetaryCents(roundingRaw),
      duePayableAmountRaw: duePayableRaw,
      duePayableAmountCents: parseMonetaryCents(duePayableRaw),
    },
    taxBreakdowns,
    allowancesCharges,
    lines,
  };
}

function extractUblParty(partyEl: XmlElement | undefined): PartyInfo {
  if (!partyEl) return {};
  const name =
    getTextByPath(partyEl, ['PartyLegalEntity', 'RegistrationName']) ??
    getTextByPath(partyEl, ['PartyName', 'Name']);

  const taxSchemes = findChildren(partyEl, 'PartyTaxScheme');
  let vatId: string | undefined;
  let taxRegistrationId: string | undefined;
  for (const ts of taxSchemes) {
    const companyId = getTextByPath(ts, ['CompanyID']);
    const schemeId = getTextByPath(ts, ['TaxScheme', 'ID'])?.toUpperCase();
    if (!companyId) continue;
    if (schemeId === 'VAT') {
      vatId = companyId;
    } else if (!taxRegistrationId) {
      taxRegistrationId = companyId;
    }
  }

  const postal = findChild(partyEl, 'PostalAddress');
  const contactEl = findChild(partyEl, 'Contact');
  const endpointEl = findChild(partyEl, 'EndpointID');

  const contactName = getTextByPath(contactEl, ['Name']);
  const contactPhone = getTextByPath(contactEl, ['Telephone']);
  const contactEmail = getTextByPath(contactEl, ['ElectronicMail']);

  return {
    name,
    vatId,
    taxRegistrationId,
    electronicAddress: endpointEl?.text.trim() || undefined,
    electronicAddressScheme: endpointEl?.attributes.schemeID,
    street: getTextByPath(postal, ['StreetName']),
    city: getTextByPath(postal, ['CityName']),
    postalCode: getTextByPath(postal, ['PostalZone']),
    countryCode: getTextByPath(postal, ['Country', 'IdentificationCode']),
    contact:
      contactName || contactPhone || contactEmail
        ? { name: contactName, phone: contactPhone, email: contactEmail }
        : undefined,
  };
}

function extractUblInvoice(root: XmlElement, syntax: 'UBL_INVOICE' | 'UBL_CREDIT_NOTE'): ParsedInvoice {
  const specificationId = getTextByPath(root, ['CustomizationID']);
  const businessProcessId = getTextByPath(root, ['ProfileID']);
  const currencyCode = getTextByPath(root, ['DocumentCurrencyCode']);
  const typeCode =
    syntax === 'UBL_CREDIT_NOTE'
      ? getTextByPath(root, ['CreditNoteTypeCode'])
      : getTextByPath(root, ['InvoiceTypeCode']);

  const seller = extractUblParty(findByPath(root, ['AccountingSupplierParty', 'Party']));
  const buyer = extractUblParty(findByPath(root, ['AccountingCustomerParty', 'Party']));

  // Payment
  const paymentMeansEl = findChild(root, 'PaymentMeans');
  const paymentTermsEl = findChild(root, 'PaymentTerms');
  const payment: PaymentInfo = {
    meansCode: getTextByPath(paymentMeansEl, ['PaymentMeansCode']),
    iban: getTextByPath(paymentMeansEl, ['PayeeFinancialAccount', 'ID']),
    bic: getTextByPath(paymentMeansEl, ['PayeeFinancialAccount', 'FinancialInstitutionBranch', 'ID']),
    paymentTerms: getTextByPath(paymentTermsEl, ['Note']),
    dueDate: getTextByPath(root, ['DueDate']),
    dueDateFormat: 'YYYY-MM-DD',
  };

  // TaxTotal & BG-23 TaxSubtotal
  const taxTotals = findChildren(root, 'TaxTotal');
  const primaryTaxTotal =
    taxTotals.find((tt) => {
      const ta = findChild(tt, 'TaxAmount');
      return !ta?.attributes.currencyID || ta.attributes.currencyID === currencyCode;
    }) ?? taxTotals[0];

  const taxTotalAmountEl = findChild(primaryTaxTotal, 'TaxAmount');
  const taxTotalRaw = taxTotalAmountEl?.text.trim() || undefined;

  const taxBreakdowns: TaxBreakdown[] = findChildren(primaryTaxTotal, 'TaxSubtotal').map((subEl) => {
    const catEl = findChild(subEl, 'TaxCategory');
    const basisRaw = getTextByPath(subEl, ['TaxableAmount']);
    const taxRaw = getTextByPath(subEl, ['TaxAmount']);
    return {
      categoryCode: getTextByPath(catEl, ['ID']),
      ratePercent: getTextByPath(catEl, ['Percent']),
      basisAmountRaw: basisRaw,
      basisAmountCents: parseMonetaryCents(basisRaw),
      taxAmountRaw: taxRaw,
      taxAmountCents: parseMonetaryCents(taxRaw),
      exemptionReasonCode: getTextByPath(catEl, ['TaxExemptionReasonCode']),
      exemptionReason: getTextByPath(catEl, ['TaxExemptionReason']),
    };
  });

  // Document-level Allowances / Charges
  const allowancesCharges: AllowanceCharge[] = findChildren(root, 'AllowanceCharge').map((acEl) => {
    const indicator = getTextByPath(acEl, ['ChargeIndicator'])?.toLowerCase();
    const amountRaw = getTextByPath(acEl, ['Amount']);
    const catEl = findChild(acEl, 'TaxCategory');
    return {
      isCharge: indicator === 'true',
      amountRaw,
      amountCents: parseMonetaryCents(amountRaw),
      taxCategoryCode: getTextByPath(catEl, ['ID']),
      taxRatePercent: getTextByPath(catEl, ['Percent']),
      reason: getTextByPath(acEl, ['AllowanceChargeReason']),
    };
  });

  // LegalMonetaryTotal
  const lmt = findChild(root, 'LegalMonetaryTotal');
  const lineExtRaw = getTextByPath(lmt, ['LineExtensionAmount']);
  const allowRaw = getTextByPath(lmt, ['AllowanceTotalAmount']);
  const chargeRaw = getTextByPath(lmt, ['ChargeTotalAmount']);
  const taxBasisRaw = getTextByPath(lmt, ['TaxExclusiveAmount']);
  const grandTotalRaw = getTextByPath(lmt, ['TaxInclusiveAmount']);
  const prepaidRaw = getTextByPath(lmt, ['PrepaidAmount']);
  const roundingRaw = getTextByPath(lmt, ['PayableRoundingAmount']);
  const duePayableRaw = getTextByPath(lmt, ['PayableAmount']);

  // Lines
  const lineTag = syntax === 'UBL_CREDIT_NOTE' ? 'CreditNoteLine' : 'InvoiceLine';
  const qtyTag = syntax === 'UBL_CREDIT_NOTE' ? 'CreditedQuantity' : 'InvoicedQuantity';

  const lines: InvoiceLine[] = findChildren(root, lineTag).map((lineEl) => {
    const qtyEl = findChild(lineEl, qtyTag);
    const itemEl = findChild(lineEl, 'Item');
    const taxCatEl = findChild(itemEl, 'ClassifiedTaxCategory');
    const lineNetRaw = getTextByPath(lineEl, ['LineExtensionAmount']);
    return {
      id: getTextByPath(lineEl, ['ID']),
      name: getTextByPath(itemEl, ['Name']),
      quantityRaw: qtyEl?.text.trim() || undefined,
      unitCode: qtyEl?.attributes.unitCode,
      netPriceRaw: getTextByPath(lineEl, ['Price', 'PriceAmount']),
      lineNetAmountRaw: lineNetRaw,
      lineNetAmountCents: parseMonetaryCents(lineNetRaw),
      taxCategoryCode: getTextByPath(taxCatEl, ['ID']),
      taxRatePercent: getTextByPath(taxCatEl, ['Percent']),
    };
  });

  return {
    syntax,
    profile: detectProfile(specificationId, syntax),
    specificationId,
    businessProcessId,
    invoiceNumber: getTextByPath(root, ['ID']),
    issueDate: getTextByPath(root, ['IssueDate']),
    issueDateFormat: 'YYYY-MM-DD',
    typeCode,
    currencyCode,
    buyerReference: getTextByPath(root, ['BuyerReference']),
    seller,
    buyer,
    payment,
    totals: {
      lineExtensionAmountRaw: lineExtRaw,
      lineExtensionAmountCents: parseMonetaryCents(lineExtRaw),
      allowanceTotalAmountRaw: allowRaw,
      allowanceTotalAmountCents: parseMonetaryCents(allowRaw),
      chargeTotalAmountRaw: chargeRaw,
      chargeTotalAmountCents: parseMonetaryCents(chargeRaw),
      taxBasisTotalAmountRaw: taxBasisRaw,
      taxBasisTotalAmountCents: parseMonetaryCents(taxBasisRaw),
      taxTotalAmountRaw: taxTotalRaw,
      taxTotalAmountCents: parseMonetaryCents(taxTotalRaw),
      taxTotalCurrency: taxTotalAmountEl?.attributes.currencyID,
      grandTotalAmountRaw: grandTotalRaw,
      grandTotalAmountCents: parseMonetaryCents(grandTotalRaw),
      prepaidAmountRaw: prepaidRaw,
      prepaidAmountCents: parseMonetaryCents(prepaidRaw),
      roundingAmountRaw: roundingRaw,
      roundingAmountCents: parseMonetaryCents(roundingRaw),
      duePayableAmountRaw: duePayableRaw,
      duePayableAmountCents: parseMonetaryCents(duePayableRaw),
    },
    taxBreakdowns,
    allowancesCharges,
    lines,
  };
}

export function extractInvoice(root: XmlElement): ParsedInvoice {
  const syntax = detectSyntax(root);
  if (syntax === 'CII') {
    return extractCiiInvoice(root);
  }
  if (syntax === 'UBL_INVOICE' || syntax === 'UBL_CREDIT_NOTE') {
    return extractUblInvoice(root, syntax);
  }
  return {
    syntax: 'UNKNOWN',
    profile: 'UNKNOWN',
    seller: {},
    buyer: {},
    payment: {},
    totals: {
      lineExtensionAmountCents: null,
      allowanceTotalAmountCents: null,
      chargeTotalAmountCents: null,
      taxBasisTotalAmountCents: null,
      taxTotalAmountCents: null,
      grandTotalAmountCents: null,
      prepaidAmountCents: null,
      roundingAmountCents: null,
      duePayableAmountCents: null,
    },
    taxBreakdowns: [],
    allowancesCharges: [],
    lines: [],
  };
}
