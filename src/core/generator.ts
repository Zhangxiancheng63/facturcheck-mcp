import {
  calculateLineNetCents,
  calculateVatCents,
  formatCents,
  normalizeRateKey,
  parseMonetaryCents,
  validateCalendarDate,
} from './money.js';
import type { GenerateInvoiceInput, GenerateInvoiceResult } from './types.js';
import { validateEn16931Xml } from './validator.js';
import { escapeXml } from './xmlParser.js';

const SPEC_ID_ZUGFERD_EN16931 = 'urn:cen.eu:en16931:2017';
const SPEC_ID_XRECHNUNG_3_0 =
  'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';

const ZERO_TAX_CATEGORIES = new Set(['Z', 'E', 'AE', 'K', 'G', 'O']);

interface NormalizedLine {
  id: string;
  name: string;
  quantity: string;
  unitCode: string;
  netPrice: string;
  lineNetCents: number;
  taxCategoryCode: string;
  taxRateKey: string;
}

interface NormalizedAllowanceCharge {
  isCharge: boolean;
  amountCents: number;
  taxCategoryCode: string;
  taxRateKey: string;
  reason?: string;
}

/**
 * Generates a deterministic, standards-compliant UN/CEFACT CII XML invoice
 * (ZUGFeRD 2.3 / Factur-X 1.07 EN 16931 or XRechnung 3.0 CII).
 *
 * - All monetary totals and VAT breakdowns are computed in pure integer cents.
 * - All string values are strictly XML-escaped to prevent XML injection.
 * - Automatically self-validates the generated XML against the FacturCheck rule engine.
 */
export function generateEn16931CiiXml(input: GenerateInvoiceInput): GenerateInvoiceResult {
  if (!input.lines || input.lines.length === 0) {
    throw new Error('At least one invoice line item is required to generate an EN 16931 invoice.');
  }

  const profile = input.profile ?? 'zugferd_en16931';
  const specId = profile === 'xrechnung_3_0' ? SPEC_ID_XRECHNUNG_3_0 : SPEC_ID_ZUGFERD_EN16931;
  const typeCode = (input.typeCode ?? '380').trim();
  const currency = (input.currencyCode ?? 'EUR').trim().toUpperCase();

  const issueDateCheck = validateCalendarDate(input.issueDate, 'ANY');
  if (!issueDateCheck.valid || !issueDateCheck.normalizedCii102) {
    throw new Error(`Invalid issueDate "${input.issueDate}": ${issueDateCheck.reason}`);
  }
  const issueDate102 = issueDateCheck.normalizedCii102;

  let dueDate102: string | undefined;
  if (input.payment?.dueDate) {
    const dueCheck = validateCalendarDate(input.payment.dueDate, 'ANY');
    if (!dueCheck.valid || !dueCheck.normalizedCii102) {
      throw new Error(`Invalid payment.dueDate "${input.payment.dueDate}": ${dueCheck.reason}`);
    }
    dueDate102 = dueCheck.normalizedCii102;
  }

  // Normalize lines with exact integer-cent math
  const normalizedLines: NormalizedLine[] = input.lines.map((line, idx) => {
    const lineId = (line.id ?? String(idx + 1)).trim();
    const unitCode = (line.unitCode ?? 'C62').trim();
    const taxCategoryCode = (line.taxCategoryCode ?? 'S').trim().toUpperCase();
    const taxRateKey = normalizeRateKey(line.taxRatePercent);

    let lineNetCents: number | null;
    if (line.lineNetAmount !== undefined && String(line.lineNetAmount).trim() !== '') {
      lineNetCents = parseMonetaryCents(line.lineNetAmount);
    } else {
      lineNetCents = calculateLineNetCents(line.quantity, line.netPrice);
    }
    if (lineNetCents === null) {
      throw new Error(`Line #${idx + 1} has invalid quantity, netPrice, or lineNetAmount.`);
    }

    return {
      id: lineId,
      name: line.name,
      quantity: String(line.quantity).trim(),
      unitCode,
      netPrice: String(line.netPrice).trim(),
      lineNetCents,
      taxCategoryCode,
      taxRateKey,
    };
  });

  // Normalize document-level allowances & charges
  const normalizedAC: NormalizedAllowanceCharge[] = (input.allowancesCharges ?? []).map((ac, idx) => {
    const cents = parseMonetaryCents(ac.amount);
    if (cents === null || cents < 0) {
      throw new Error(`allowancesCharges[${idx}] must have a non-negative 2-decimal amount.`);
    }
    return {
      isCharge: Boolean(ac.isCharge),
      amountCents: cents,
      taxCategoryCode: (ac.taxCategoryCode ?? 'S').trim().toUpperCase(),
      taxRateKey: normalizeRateKey(ac.taxRatePercent),
      reason: ac.reason,
    };
  });

  // Aggregate integer-cent totals
  const lineExtensionCents = normalizedLines.reduce((acc, l) => acc + l.lineNetCents, 0);
  const allowanceTotalCents = normalizedAC
    .filter((a) => !a.isCharge)
    .reduce((acc, a) => acc + a.amountCents, 0);
  const chargeTotalCents = normalizedAC
    .filter((a) => a.isCharge)
    .reduce((acc, a) => acc + a.amountCents, 0);
  const taxBasisTotalCents = lineExtensionCents - allowanceTotalCents + chargeTotalCents;

  // Deterministic VAT breakdown grouping (BG-23)
  const vatGroups = new Map<
    string,
    { categoryCode: string; rateKey: string; basisCents: number }
  >();

  const addToVatGroup = (categoryCode: string, rateKey: string, deltaCents: number) => {
    const key = `${categoryCode}|${rateKey}`;
    const existing = vatGroups.get(key);
    if (existing) {
      existing.basisCents += deltaCents;
    } else {
      vatGroups.set(key, { categoryCode, rateKey, basisCents: deltaCents });
    }
  };

  for (const line of normalizedLines) {
    addToVatGroup(line.taxCategoryCode, line.taxRateKey, line.lineNetCents);
  }
  for (const ac of normalizedAC) {
    addToVatGroup(ac.taxCategoryCode, ac.taxRateKey, ac.isCharge ? ac.amountCents : -ac.amountCents);
  }

  const sortedVatBreakdowns = Array.from(vatGroups.values())
    .sort((a, b) => `${a.categoryCode}|${a.rateKey}`.localeCompare(`${b.categoryCode}|${b.rateKey}`))
    .map((group) => {
      let taxCents = 0;
      if (!ZERO_TAX_CATEGORIES.has(group.categoryCode)) {
        const computed = calculateVatCents(group.basisCents, group.rateKey);
        if (computed === null) {
          throw new Error(`Invalid VAT rate "${group.rateKey}" for category "${group.categoryCode}".`);
        }
        taxCents = computed;
      }
      return {
        ...group,
        taxCents,
      };
    });

  const taxTotalCents = sortedVatBreakdowns.reduce((acc, g) => acc + g.taxCents, 0);
  const grandTotalCents = taxBasisTotalCents + taxTotalCents;

  let prepaidCents = 0;
  if (input.prepaidAmount !== undefined && String(input.prepaidAmount).trim() !== '') {
    const parsedPrepaid = parseMonetaryCents(input.prepaidAmount);
    if (parsedPrepaid === null) {
      throw new Error(`Invalid prepaidAmount "${input.prepaidAmount}".`);
    }
    prepaidCents = parsedPrepaid;
  }
  const duePayableCents = grandTotalCents - prepaidCents;

  // Build CII XML lines
  const xmlLines = normalizedLines
    .map(
      (line) => `    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${escapeXml(line.id)}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${escapeXml(line.name)}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${escapeXml(line.netPrice)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="${escapeXml(line.unitCode)}">${escapeXml(line.quantity)}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${escapeXml(line.taxCategoryCode)}</ram:CategoryCode>
          <ram:RateApplicablePercent>${escapeXml(line.taxRateKey)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${formatCents(line.lineNetCents)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`
    )
    .join('\n');

  const sellerContactXml =
    input.seller.contact &&
    (input.seller.contact.name || input.seller.contact.phone || input.seller.contact.email)
      ? `
        <ram:DefinedTradeContact>${
          input.seller.contact.name
            ? `
          <ram:PersonName>${escapeXml(input.seller.contact.name)}</ram:PersonName>`
            : ''
        }${
          input.seller.contact.phone
            ? `
          <ram:TelephoneUniversalCommunication>
            <ram:CompleteNumber>${escapeXml(input.seller.contact.phone)}</ram:CompleteNumber>
          </ram:TelephoneUniversalCommunication>`
            : ''
        }${
          input.seller.contact.email
            ? `
          <ram:EmailURIUniversalCommunication>
            <ram:URIID>${escapeXml(input.seller.contact.email)}</ram:URIID>
          </ram:EmailURIUniversalCommunication>`
            : ''
        }
        </ram:DefinedTradeContact>`
      : '';

  const sellerElectronicXml = input.seller.electronicAddress
    ? `
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="${escapeXml(input.seller.electronicAddressScheme ?? 'EM')}">${escapeXml(input.seller.electronicAddress)}</ram:URIID>
        </ram:URIUniversalCommunication>`
    : '';

  const buyerElectronicXml = input.buyer.electronicAddress
    ? `
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="${escapeXml(input.buyer.electronicAddressScheme ?? 'EM')}">${escapeXml(input.buyer.electronicAddress)}</ram:URIID>
        </ram:URIUniversalCommunication>`
    : '';

  const paymentMeansXml =
    input.payment?.meansCode || input.payment?.iban
      ? `
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>${escapeXml(input.payment?.meansCode ?? '58')}</ram:TypeCode>${
          input.payment?.iban
            ? `
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>${escapeXml(input.payment.iban.replace(/\s+/g, '').toUpperCase())}</ram:IBANID>
        </ram:PayeePartyCreditorFinancialAccount>`
            : ''
        }${
          input.payment?.bic
            ? `
        <ram:PayeeSpecifiedCreditorFinancialInstitution>
          <ram:BICID>${escapeXml(input.payment.bic.replace(/\s+/g, '').toUpperCase())}</ram:BICID>
        </ram:PayeeSpecifiedCreditorFinancialInstitution>`
            : ''
        }
      </ram:SpecifiedTradeSettlementPaymentMeans>`
      : '';

  const taxBreakdownsXml = sortedVatBreakdowns
    .map(
      (tb) => `      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${formatCents(tb.taxCents)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${formatCents(tb.basisCents)}</ram:BasisAmount>
        <ram:CategoryCode>${escapeXml(tb.categoryCode)}</ram:CategoryCode>
        <ram:RateApplicablePercent>${escapeXml(tb.rateKey)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>`
    )
    .join('\n');

  const allowanceChargesXml = normalizedAC
    .map(
      (ac) => `      <ram:SpecifiedTradeAllowanceCharge>
        <ram:ChargeIndicator>
          <udt:Indicator>${ac.isCharge ? 'true' : 'false'}</udt:Indicator>
        </ram:ChargeIndicator>
        <ram:ActualAmount>${formatCents(ac.amountCents)}</ram:ActualAmount>${
          ac.reason
            ? `
        <ram:Reason>${escapeXml(ac.reason)}</ram:Reason>`
            : ''
        }
        <ram:CategoryTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${escapeXml(ac.taxCategoryCode)}</ram:CategoryCode>
          <ram:RateApplicablePercent>${escapeXml(ac.taxRateKey)}</ram:RateApplicablePercent>
        </ram:CategoryTradeTax>
      </ram:SpecifiedTradeAllowanceCharge>`
    )
    .join('\n');

  const paymentTermsXml =
    input.payment?.paymentTerms || dueDate102
      ? `
      <ram:SpecifiedTradePaymentTerms>${
        input.payment?.paymentTerms
          ? `
        <ram:Description>${escapeXml(input.payment.paymentTerms)}</ram:Description>`
          : ''
      }${
        dueDate102
          ? `
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${dueDate102}</udt:DateTimeString>
        </ram:DueDateDateTime>`
          : ''
      }
      </ram:SpecifiedTradePaymentTerms>`
      : '';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice
  xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:xs="http://www.w3.org/2001/XMLSchema"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>${
    profile === 'xrechnung_3_0'
      ? `
    <ram:BusinessProcessSpecifiedDocumentContextParameter>
      <ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>
    </ram:BusinessProcessSpecifiedDocumentContextParameter>`
      : ''
  }
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>${escapeXml(specId)}</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${escapeXml(input.invoiceNumber)}</ram:ID>
    <ram:TypeCode>${escapeXml(typeCode)}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${issueDate102}</udt:DateTimeString>
    </ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
${xmlLines}
    <ram:ApplicableHeaderTradeAgreement>${
      input.buyerReference
        ? `
      <ram:BuyerReference>${escapeXml(input.buyerReference)}</ram:BuyerReference>`
        : ''
    }
      <ram:SellerTradeParty>
        <ram:Name>${escapeXml(input.seller.name)}</ram:Name>${sellerContactXml}
        <ram:PostalTradeAddress>${
          input.seller.postalCode
            ? `
          <ram:PostcodeCode>${escapeXml(input.seller.postalCode)}</ram:PostcodeCode>`
            : ''
        }${
          input.seller.street
            ? `
          <ram:LineOne>${escapeXml(input.seller.street)}</ram:LineOne>`
            : ''
        }${
          input.seller.city
            ? `
          <ram:CityName>${escapeXml(input.seller.city)}</ram:CityName>`
            : ''
        }
          <ram:CountryID>${escapeXml(input.seller.countryCode.trim().toUpperCase())}</ram:CountryID>
        </ram:PostalTradeAddress>${sellerElectronicXml}${
          input.seller.vatId
            ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${escapeXml(input.seller.vatId.replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedTaxRegistration>`
            : ''
        }
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${escapeXml(input.buyer.name)}</ram:Name>
        <ram:PostalTradeAddress>${
          input.buyer.postalCode
            ? `
          <ram:PostcodeCode>${escapeXml(input.buyer.postalCode)}</ram:PostcodeCode>`
            : ''
        }${
          input.buyer.street
            ? `
          <ram:LineOne>${escapeXml(input.buyer.street)}</ram:LineOne>`
            : ''
        }${
          input.buyer.city
            ? `
          <ram:CityName>${escapeXml(input.buyer.city)}</ram:CityName>`
            : ''
        }
          <ram:CountryID>${escapeXml(input.buyer.countryCode.trim().toUpperCase())}</ram:CountryID>
        </ram:PostalTradeAddress>${buyerElectronicXml}${
          input.buyer.vatId
            ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${escapeXml(input.buyer.vatId.replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedTaxRegistration>`
            : ''
        }
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery />
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>${escapeXml(currency)}</ram:InvoiceCurrencyCode>${paymentMeansXml}
${taxBreakdownsXml}${
    allowanceChargesXml
      ? `
${allowanceChargesXml}`
      : ''
  }${paymentTermsXml}
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${formatCents(lineExtensionCents)}</ram:LineTotalAmount>${
          chargeTotalCents > 0
            ? `
        <ram:ChargeTotalAmount>${formatCents(chargeTotalCents)}</ram:ChargeTotalAmount>`
            : ''
        }${
          allowanceTotalCents > 0
            ? `
        <ram:AllowanceTotalAmount>${formatCents(allowanceTotalCents)}</ram:AllowanceTotalAmount>`
            : ''
        }
        <ram:TaxBasisTotalAmount>${formatCents(taxBasisTotalCents)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="${escapeXml(currency)}">${formatCents(taxTotalCents)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${formatCents(grandTotalCents)}</ram:GrandTotalAmount>${
          prepaidCents !== 0
            ? `
        <ram:TotalPrepaidAmount>${formatCents(prepaidCents)}</ram:TotalPrepaidAmount>`
            : ''
        }
        <ram:DuePayableAmount>${formatCents(duePayableCents)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;

  const validation = validateEn16931Xml(xml, {
    germanXRechnung: profile === 'xrechnung_3_0',
  });

  return {
    xml,
    totals: {
      lineExtensionAmount: formatCents(lineExtensionCents),
      allowanceTotalAmount: formatCents(allowanceTotalCents),
      chargeTotalAmount: formatCents(chargeTotalCents),
      taxBasisTotalAmount: formatCents(taxBasisTotalCents),
      taxTotalAmount: formatCents(taxTotalCents),
      grandTotalAmount: formatCents(grandTotalCents),
      prepaidAmount: formatCents(prepaidCents),
      duePayableAmount: formatCents(duePayableCents),
    },
    validation,
  };
}
