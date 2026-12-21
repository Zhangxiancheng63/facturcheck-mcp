import { describe, expect, it } from 'vitest';
import {
  SAMPLE_INVOICES,
  calculateLineNetCents,
  calculateVatCents,
  formatCents,
  parseMonetaryCents,
  validateEn16931Xml,
  validateIbanMod97,
} from '../src/core/index.js';

const VALID_CII = SAMPLE_INVOICES.find((s) => s.id === 'valid-zugferd')!.xml;
const BROKEN_MATH_CII = SAMPLE_INVOICES.find((s) => s.id === 'broken-math-tax')!.xml;
const BROKEN_XR_UBL = SAMPLE_INVOICES.find((s) => s.id === 'broken-xrechnung-de')!.xml;

const VALID_UBL_CREDIT_NOTE = `<?xml version="1.0" encoding="UTF-8"?>
<cn:CreditNote
  xmlns:cn="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>CN-2026-007</cbc:ID>
  <cbc:IssueDate>2026-05-01</cbc:IssueDate>
  <cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>04011000-12345-03</cbc:BuyerReference>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PostalAddress>
        <cbc:CityName>Berlin</cbc:CityName>
        <cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>DE284756190</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity><cbc:RegistrationName>SpreeData GmbH</cbc:RegistrationName></cac:PartyLegalEntity>
      <cac:Contact>
        <cbc:Name>Marcus Weber</cbc:Name>
        <cbc:Telephone>+49 30 123456</cbc:Telephone>
        <cbc:ElectronicMail>billing@spreedata.de</cbc:ElectronicMail>
      </cac:Contact>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PostalAddress>
        <cbc:CityName>Bonn</cbc:CityName>
        <cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      <cac:PartyLegalEntity><cbc:RegistrationName>Bundesamt fuer Digitalisierung</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>
    <cac:PayeeFinancialAccount><cbc:ID>DE89370400440532013000</cbc:ID></cac:PayeeFinancialAccount>
  </cac:PaymentMeans>
  <cac:PaymentTerms><cbc:Note>Credit applied to account</cbc:Note></cac:PaymentTerms>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">19.00</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="EUR">19.00</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>19</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">100.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">119.00</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">119.00</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:CreditNoteLine>
    <cbc:ID>1</cbc:ID>
    <cbc:CreditedQuantity unitCode="HUR">1</cbc:CreditedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>Service Refund</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>19</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">100.00</cbc:PriceAmount></cac:Price>
  </cac:CreditNoteLine>
</cn:CreditNote>`;

describe('Integer-cent monetary & ISO utilities', () => {
  it('parses and formats monetary amounts without floating-point drift', () => {
    expect(parseMonetaryCents('0.10')).toBe(10);
    expect(parseMonetaryCents('0.20')).toBe(20);
    expect(formatCents((parseMonetaryCents('0.10') ?? 0) + (parseMonetaryCents('0.20') ?? 0))).toBe('0.30');
    expect(parseMonetaryCents('19.995')).toBeNull();
    expect(parseMonetaryCents('-42.05')).toBe(-4205);
    expect(formatCents(-4205)).toBe('-42.05');
  });

  it('computes exact VAT and line net amounts using BigInt half-away-from-zero', () => {
    // 333.33 * 19% = 63.3327 -> 63.33
    expect(calculateVatCents(33333, '19')).toBe(6333);
    // 10.05 * 5% = 0.5025 -> 0.50
    expect(calculateVatCents(1005, '5')).toBe(50);
    // Exact half-cent: 0.50 * 1% = 0.005 -> rounds away from zero to 0.01 (1 cent)
    expect(calculateVatCents(50, '1')).toBe(1);
    // Line net: 2.5 * 19.99 = 49.975 -> 49.98 (4998 cents)
    expect(calculateLineNetCents('2.5', '19.99')).toBe(4998);
  });

  it('validates ISO 13616 IBAN Mod-97 checksums accurately', () => {
    expect(validateIbanMod97('DE89 3704 0044 0532 0130 00').valid).toBe(true);
    expect(validateIbanMod97('FR7630006000011234567890189').valid).toBe(true);
    expect(validateIbanMod97('NL91ABNA0417164300').valid).toBe(true);
    expect(validateIbanMod97('DE00370400440532013000').valid).toBe(false);
    expect(validateIbanMod97('DE89370400440532013').valid).toBe(false);
  });
});

describe('EN 16931 CII & UBL 2.1 validation engine', () => {
  it('passes valid ZUGFeRD 2.3 CII invoice with 0 errors and extracts all BT fields', () => {
    const res = validateEn16931Xml(VALID_CII);
    expect(res.valid).toBe(true);
    expect(res.errorCount).toBe(0);
    expect(res.warningCount).toBe(0);
    expect(res.syntax).toBe('CII');
    expect(res.invoice?.invoiceNumber).toBe('RE-2026-1042');
    expect(res.invoice?.typeCode).toBe('380');
    expect(res.invoice?.currencyCode).toBe('EUR');
    expect(res.invoice?.seller.vatId).toBe('DE298765432');
    expect(res.invoice?.totals.lineExtensionAmountCents).toBe(135000);
    expect(res.invoice?.totals.taxTotalAmountCents).toBe(23850);
    expect(res.invoice?.totals.grandTotalAmountCents).toBe(158850);
    expect(res.invoice?.lines).toHaveLength(2);
    expect(res.invoice?.taxBreakdowns).toHaveLength(2);
  });

  it('passes valid German XRechnung 3.0 UBL 2.1 CreditNote (BT-3 = 381)', () => {
    const res = validateEn16931Xml(VALID_UBL_CREDIT_NOTE);
    expect(res.valid).toBe(true);
    expect(res.errorCount).toBe(0);
    expect(res.syntax).toBe('UBL_CREDIT_NOTE');
    expect(res.profile).toBe('XRECHNUNG');
    expect(res.germanXRechnungApplied).toBe(true);
    expect(res.invoice?.typeCode).toBe('381');
  });

  it('detects BR-S-08 VAT rounding error, BR-CO-14 tax mismatch, and BR-CO-15 grand total error on Sample 2', () => {
    const res = validateEn16931Xml(BROKEN_MATH_CII);
    expect(res.valid).toBe(false);
    const ruleIds = res.issues.map((i) => i.ruleId);
    expect(ruleIds).toContain('BR-S-08');
    expect(ruleIds).toContain('BR-CO-14');
    expect(ruleIds).toContain('BR-CO-15');

    const brS08 = res.issues.find((i) => i.ruleId === 'BR-S-08')!;
    expect(brS08.expected).toBe('63.33');
    expect(brS08.actual).toBe('63.35');

    const brCo15 = res.issues.find((i) => i.ruleId === 'BR-CO-15')!;
    expect(brCo15.expected).toBe('396.66');
    expect(brCo15.actual).toBe('396.68');
  });

  it('detects German XRechnung BR-DE-15, BR-DE-2, and BR-IBAN-01 on Sample 3 UBL invoice', () => {
    const res = validateEn16931Xml(BROKEN_XR_UBL);
    expect(res.valid).toBe(false);
    expect(res.syntax).toBe('UBL_INVOICE');
    expect(res.germanXRechnungApplied).toBe(true);
    const ruleIds = res.issues.map((i) => i.ruleId);
    expect(ruleIds).toContain('BR-DE-15');
    expect(ruleIds).toContain('BR-DE-2');
    expect(ruleIds).toContain('BR-IBAN-01');
  });

  it('catches BR-CO-10 when line sum does not match BT-106', () => {
    const mutated = VALID_CII.replace(
      '<ram:LineTotalAmount>1350.00</ram:LineTotalAmount>',
      '<ram:LineTotalAmount>1351.00</ram:LineTotalAmount>'
    );
    const res = validateEn16931Xml(mutated);
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'BR-CO-10')).toBe(true);
    expect(res.issues.some((i) => i.ruleId === 'BR-CO-13')).toBe(true);
  });

  it('verifies BR-CO-13 with document-level allowance (BT-107) and charge (BT-108)', () => {
    const mutated = VALID_CII.replace(
      '<ram:LineTotalAmount>1350.00</ram:LineTotalAmount>',
      '<ram:LineTotalAmount>1350.00</ram:LineTotalAmount><ram:ChargeTotalAmount>20.00</ram:ChargeTotalAmount><ram:AllowanceTotalAmount>50.00</ram:AllowanceTotalAmount>'
    );
    const res = validateEn16931Xml(mutated);
    const brCo13 = res.issues.find((i) => i.ruleId === 'BR-CO-13');
    expect(brCo13).toBeDefined();
    expect(brCo13?.expected).toBe('1320.00');
    expect(brCo13?.actual).toBe('1350.00');
  });

  it('catches BR-CO-16 when prepaid (BT-113) or payable (BT-115) does not reconcile', () => {
    const mutated = VALID_CII.replace(
      '<ram:DuePayableAmount>1588.50</ram:DuePayableAmount>',
      '<ram:TotalPrepaidAmount>500.00</ram:TotalPrepaidAmount><ram:DuePayableAmount>1588.50</ram:DuePayableAmount>'
    );
    const res = validateEn16931Xml(mutated);
    const brCo16 = res.issues.find((i) => i.ruleId === 'BR-CO-16');
    expect(brCo16).toBeDefined();
    expect(brCo16?.expected).toBe('1088.50');
    expect(brCo16?.actual).toBe('1588.50');
  });

  it('catches BR-05 invalid ISO 4217 currency code', () => {
    const mutated = VALID_CII.replace(
      '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>',
      '<ram:InvoiceCurrencyCode>BTC</ram:InvoiceCurrencyCode>'
    );
    const res = validateEn16931Xml(mutated);
    expect(res.issues.some((i) => i.ruleId === 'BR-05' && i.actual === 'BTC')).toBe(true);
  });

  it('catches BR-03-FMT invalid calendar date (Feb 30) and wrong CII format attribute', () => {
    const badDate = VALID_CII.replace('20260415', '20260230');
    expect(validateEn16931Xml(badDate).issues.some((i) => i.ruleId === 'BR-03-FMT')).toBe(true);

    const badFormat = VALID_CII.replace('format="102">20260415', 'format="203">20260415');
    expect(validateEn16931Xml(badFormat).issues.some((i) => i.ruleId === 'BR-03-FMT')).toBe(true);
  });

  it('catches BR-04 invalid UNTDID 1001 type code and BR-DE-17 disallowed XRechnung code', () => {
    const invalidType = VALID_CII.replace('<ram:TypeCode>380</ram:TypeCode>', '<ram:TypeCode>999</ram:TypeCode>');
    expect(validateEn16931Xml(invalidType).issues.some((i) => i.ruleId === 'BR-04')).toBe(true);

    // 386 (Prepayment invoice) is valid in EN 16931 core, but forbidden by German XRechnung BR-DE-17
    const xrDisallowed = VALID_UBL_CREDIT_NOTE.replace(
      '<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>',
      '<cbc:CreditNoteTypeCode>386</cbc:CreditNoteTypeCode>'
    );
    const res = validateEn16931Xml(xrDisallowed);
    expect(res.issues.some((i) => i.ruleId === 'BR-DE-17')).toBe(true);
  });

  it('enforces BR-DE-1, BR-DE-21, and BR-DE-23-a when German XRechnung mode is forced', () => {
    const noTermsOrIban = VALID_CII
      .replace(/<ram:SpecifiedTradePaymentTerms>[\s\S]*?<\/ram:SpecifiedTradePaymentTerms>/, '')
      .replace(/<ram:PayeePartyCreditorFinancialAccount>[\s\S]*?<\/ram:PayeePartyCreditorFinancialAccount>/, '');

    const res = validateEn16931Xml(noTermsOrIban, { germanXRechnung: true });
    expect(res.germanXRechnungApplied).toBe(true);
    const ids = res.issues.map((i) => i.ruleId);
    expect(ids).toContain('BR-DE-1');
    expect(ids).toContain('BR-DE-21');
    expect(ids).toContain('BR-DE-23-a');
  });

  it('catches BR-Z-09 when zero-rated/reverse-charge VAT category has non-zero VAT amount', () => {
    const badReverseCharge = VALID_CII
      .replace(
        `<ram:CategoryCode>S</ram:CategoryCode>\n        <ram:RateApplicablePercent>7</ram:RateApplicablePercent>`,
        `<ram:CategoryCode>AE</ram:CategoryCode>\n        <ram:RateApplicablePercent>0</ram:RateApplicablePercent>`
      );
    const res = validateEn16931Xml(badReverseCharge);
    expect(res.issues.some((i) => i.ruleId === 'BR-Z-09')).toBe(true);
  });

  it('catches missing mandatory header fields (BR-01, BR-02, BR-06, BR-07, BR-08, BR-10, BR-16)', () => {
    const bareCii = `<?xml version="1.0" encoding="UTF-8"?>
      <rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100">
        <rsm:ExchangedDocumentContext/>
        <rsm:ExchangedDocument/>
        <rsm:SupplyChainTradeTransaction/>
      </rsm:CrossIndustryInvoice>`;
    const res = validateEn16931Xml(bareCii);
    expect(res.valid).toBe(false);
    const ids = new Set(res.issues.map((i) => i.ruleId));
    for (const expectedId of ['BR-01', 'BR-02', 'BR-03', 'BR-04', 'BR-05', 'BR-06', 'BR-07', 'BR-08', 'BR-10', 'BR-12', 'BR-13', 'BR-14', 'BR-15', 'BR-16', 'BR-CO-18']) {
      expect(ids.has(expectedId)).toBe(true);
    }
  });
});

describe('Security & XXE attack prevention', () => {
  it('strictly blocks <!DOCTYPE> and <!ENTITY> XXE payloads with SEC-XXE-01', () => {
    const xxePayload = `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
      <rsm:CrossIndustryInvoice><rsm:ExchangedDocument><ram:ID>&xxe;</ram:ID></rsm:ExchangedDocument></rsm:CrossIndustryInvoice>`;
    const res = validateEn16931Xml(xxePayload);
    expect(res.valid).toBe(false);
    expect(res.issues[0].ruleId).toBe('SEC-XXE-01');
  });

  it('strictly blocks standalone <!ENTITY> Billion Laughs fragments with SEC-XXE-01', () => {
    const entityPayload = `<?xml version="1.0"?><!ENTITY lol "lol"><Invoice/>`;
    const res = validateEn16931Xml(entityPayload);
    expect(res.valid).toBe(false);
    expect(res.issues[0].ruleId).toBe('SEC-XXE-01');
  });

  it('strictly blocks undeclared custom entity references (&evil;) with SEC-XXE-01', () => {
    const customEntityXml = VALID_CII.replace('RE-2026-1042', 'RE-&customEntity;-1042');
    const res = validateEn16931Xml(customEntityXml);
    expect(res.valid).toBe(false);
    expect(res.issues[0].ruleId).toBe('SEC-XXE-01');
  });

  it('rejects malformed XML and unknown root elements with XML-01', () => {
    const malformed = '<rsm:CrossIndustryInvoice><unclosed></rsm:CrossIndustryInvoice>';
    expect(validateEn16931Xml(malformed).issues[0].ruleId).toBe('XML-01');

    const wrongRoot = '<?xml version="1.0"?><PurchaseOrder><ID>123</ID></PurchaseOrder>';
    expect(validateEn16931Xml(wrongRoot).issues[0].ruleId).toBe('XML-01');
  });
});
