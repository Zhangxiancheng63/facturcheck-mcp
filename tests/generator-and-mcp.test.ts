import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GENERATOR_INPUT,
  SAMPLE_INVOICES,
  exportValidationReportHtml,
  exportValidationReportJson,
  generateEn16931CiiXml,
  validateEn16931Xml,
} from '../src/core/index.js';
import { MCP_TOOL_DEFINITIONS, handleToolCall } from '../src/mcp/handlers.js';
import { createFacturCheckMcpServer } from '../src/mcp/server.js';

describe('Deterministic EN 16931 CII XML generator', () => {
  it('generates ZUGFeRD 2.3 / Factur-X 1.07 CII XML that passes 100% round-trip validation', () => {
    const result = generateEn16931CiiXml(DEFAULT_GENERATOR_INPUT);
    expect(result.validation.valid).toBe(true);
    expect(result.validation.errorCount).toBe(0);
    expect(result.validation.warningCount).toBe(0);
    expect(result.totals.lineExtensionAmount).toBe('2150.00');
    expect(result.totals.taxTotalAmount).toBe('408.50');
    expect(result.totals.grandTotalAmount).toBe('2558.50');
    expect(result.totals.duePayableAmount).toBe('2558.50');

    // Independent re-validation round trip
    const roundTrip = validateEn16931Xml(result.xml);
    expect(roundTrip.valid).toBe(true);
    expect(roundTrip.errorCount).toBe(0);
  });

  it('generates German XRechnung 3.0 CII XML passing all BR-DE-* rules with 0 errors and 0 warnings', () => {
    const result = generateEn16931CiiXml({
      ...DEFAULT_GENERATOR_INPUT,
      profile: 'xrechnung_3_0',
      buyerReference: '04011000-12345-03',
    });
    expect(result.validation.valid).toBe(true);
    expect(result.validation.germanXRechnungApplied).toBe(true);
    expect(result.validation.errorCount).toBe(0);
    expect(result.validation.warningCount).toBe(0);
  });

  it('handles mixed VAT rates, document allowances/charges, and prepaid deductions in integer cents', () => {
    const result = generateEn16931CiiXml({
      ...DEFAULT_GENERATOR_INPUT,
      prepaidAmount: '500.00',
      allowancesCharges: [
        { isCharge: false, amount: '50.00', taxCategoryCode: 'S', taxRatePercent: 19, reason: 'Loyalty discount' },
        { isCharge: true, amount: '25.00', taxCategoryCode: 'S', taxRatePercent: 7, reason: 'Express shipping' },
      ],
      lines: [
        { name: 'Software License', quantity: 3, unitCode: 'C62', netPrice: '333.33', taxCategoryCode: 'S', taxRatePercent: 19 },
        { name: 'Printed Manual', quantity: 2, unitCode: 'C62', netPrice: '40.00', taxCategoryCode: 'S', taxRatePercent: 7 },
        { name: 'Intra-EU Reverse Charge Advisory', quantity: 1, unitCode: 'HUR', netPrice: '200.00', taxCategoryCode: 'AE', taxRatePercent: 0 },
      ],
    });
    // Lines: 999.99 (19%) + 80.00 (7%) + 200.00 (AE 0%) = 1279.99
    // Tax basis: 1279.99 - 50.00 + 25.00 = 1254.99
    // VAT 19% on (999.99 - 50.00 = 949.99) = round(180.4981) = 180.50
    // VAT 7% on (80.00 + 25.00 = 105.00) = 7.35
    // VAT AE on 200.00 = 0.00
    // Total VAT = 187.85; Grand Total = 1442.84; Prepaid = 500.00; Due = 942.84
    expect(result.totals.lineExtensionAmount).toBe('1279.99');
    expect(result.totals.allowanceTotalAmount).toBe('50.00');
    expect(result.totals.chargeTotalAmount).toBe('25.00');
    expect(result.totals.taxBasisTotalAmount).toBe('1254.99');
    expect(result.totals.taxTotalAmount).toBe('187.85');
    expect(result.totals.grandTotalAmount).toBe('1442.84');
    expect(result.totals.duePayableAmount).toBe('942.84');
    expect(result.validation.valid).toBe(true);
    expect(result.validation.errorCount).toBe(0);
  });

  it('escapes XML injection payloads in seller, buyer, and line strings cleanly', () => {
    const injectionName = `Müller & Söhne <GmbH> "Pro" '100%' </ram:Name><ram:Injected/>`;
    const result = generateEn16931CiiXml({
      ...DEFAULT_GENERATOR_INPUT,
      seller: {
        ...DEFAULT_GENERATOR_INPUT.seller,
        name: injectionName,
      },
      lines: [
        {
          name: 'License <Enterprise & "Audit"> & Co.',
          quantity: 1,
          unitCode: 'C62',
          netPrice: '100.00',
          taxCategoryCode: 'S',
          taxRatePercent: 19,
        },
      ],
    });
    expect(result.xml).not.toContain('<ram:Injected/>');
    expect(result.xml).toContain('&lt;ram:Injected/&gt;');
    expect(result.validation.valid).toBe(true);
    expect(result.validation.invoice?.seller.name).toBe(injectionName);
    expect(result.validation.invoice?.lines[0].name).toBe('License <Enterprise & "Audit"> & Co.');
  });

  it('exports JSON and XSS-safe HTML compliance reports', () => {
    const brokenXml = SAMPLE_INVOICES[1].xml.replace(
      'INV-2026-BAD-MATH',
      'INV-&lt;script&gt;alert(1)&lt;/script&gt;'
    );
    const res = validateEn16931Xml(brokenXml);
    const jsonText = exportValidationReportJson(res);
    const parsed = JSON.parse(jsonText);
    expect(parsed.valid).toBe(false);
    expect(parsed.errorCount).toBeGreaterThan(0);

    const html = exportValidationReportHtml(res, 'test.xml');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('Local stdio MCP server & deterministic tool handlers', () => {
  it('registers all 3 deterministic tools with JSON schemas and instantiates Server cleanly', () => {
    const names = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    expect(names).toEqual([
      'validate_en16931_xml',
      'generate_zugferd_xml',
      'explain_en16931_rule',
    ]);
    const server = createFacturCheckMcpServer();
    expect(server).toBeDefined();
  });

  it('executes validate_en16931_xml MCP tool for compliant and failing XML', () => {
    const passRes = handleToolCall('validate_en16931_xml', {
      xml: SAMPLE_INVOICES[0].xml,
    });
    expect(passRes.isError).toBeUndefined();
    const passJson = JSON.parse(passRes.content[0].text);
    expect(passJson.valid).toBe(true);
    expect(passJson.summary.invoiceNumber).toBe('RE-2026-1042');

    const failRes = handleToolCall('validate_en16931_xml', {
      xml: SAMPLE_INVOICES[2].xml,
      germanXRechnung: true,
    });
    const failJson = JSON.parse(failRes.content[0].text);
    expect(failJson.valid).toBe(false);
    expect(failJson.issues.some((i: { ruleId: string }) => i.ruleId === 'BR-DE-15')).toBe(true);
  });

  it('executes generate_zugferd_xml MCP tool and returns self-verified XML', () => {
    const genRes = handleToolCall('generate_zugferd_xml', DEFAULT_GENERATOR_INPUT);
    expect(genRes.isError).toBeUndefined();
    const payload = JSON.parse(genRes.content[0].text);
    expect(payload.valid).toBe(true);
    expect(payload.totals.grandTotalAmount).toBe('2558.50');
    expect(payload.xml).toContain('<rsm:CrossIndustryInvoice');
  });

  it('executes explain_en16931_rule MCP tool for exact lookup, keyword search, and category filter', () => {
    const exact = JSON.parse(
      handleToolCall('explain_en16931_rule', { ruleId: 'BR-DE-15' }).content[0].text
    );
    expect(exact.matchCount).toBe(1);
    expect(exact.rules[0].ruleId).toBe('BR-DE-15');
    expect(exact.rules[0].btTerms).toContain('BT-10');

    const keyword = JSON.parse(
      handleToolCall('explain_en16931_rule', { query: 'IBAN' }).content[0].text
    );
    expect(keyword.matchCount).toBeGreaterThanOrEqual(1);
    expect(keyword.rules.some((r: { ruleId: string }) => r.ruleId === 'BR-IBAN-01')).toBe(true);

    const germanOnly = JSON.parse(
      handleToolCall('explain_en16931_rule', { category: 'german_xrechnung' }).content[0].text
    );
    expect(germanOnly.matchCount).toBeGreaterThanOrEqual(6);
  });

  it('handles unknown tools and missing required arguments gracefully with isError=true', () => {
    const badArgs = handleToolCall('validate_en16931_xml', { xml: '' });
    expect(badArgs.isError).toBe(true);

    const unknownTool = handleToolCall('non_existent_tool', {});
    expect(unknownTool.isError).toBe(true);
  });
});
