import {
  RULE_CATALOG,
  formatCents,
  generateEn16931CiiXml,
  searchRules,
  validateEn16931Xml,
  type GenerateInvoiceInput,
  type RuleCategory,
} from '../core/index.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export const MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = [
  {
    name: 'validate_en16931_xml',
    description:
      'Deterministically validate an EN 16931 e-invoice XML (UN/CEFACT CII ZUGFeRD 2.3 / Factur-X 1.07 or OASIS UBL 2.1 XRechnung 3.0 / Peppol BIS 3.0). Runs 30+ integer-cent business rules including BR-01..BR-16, BR-CO-10..BR-CO-16, BR-S-08, IBAN Mod-97, XXE blocking, and German BR-DE-* XRechnung checks with zero LLM calls.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['xml'],
      properties: {
        xml: {
          type: 'string',
          description: 'Full UTF-8 XML content of the CII or UBL 2.1 invoice.',
        },
        germanXRechnung: {
          type: 'boolean',
          description:
            'Optional. Force German XRechnung (BR-DE-1, BR-DE-2, BR-DE-15, BR-DE-17, BR-DE-21, BR-DE-23-a) rules even if BT-24 does not declare an XRechnung URN. Auto-enabled whenever BT-24 contains "xrechnung".',
        },
      },
    },
  },
  {
    name: 'generate_zugferd_xml',
    description:
      'Deterministically generate a standards-compliant UN/CEFACT CII XML invoice (ZUGFeRD 2.3 / Factur-X 1.07 EN 16931 or XRechnung 3.0 CII) from structured JSON. Uses integer-cent arithmetic for all totals/VAT breakdowns, escapes all strings against XML injection, and self-validates the output.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['invoiceNumber', 'issueDate', 'seller', 'buyer', 'lines'],
      properties: {
        profile: {
          type: 'string',
          enum: ['zugferd_en16931', 'xrechnung_3_0'],
          description: 'Target EN 16931 CII profile (default: "zugferd_en16931").',
        },
        invoiceNumber: { type: 'string', description: 'BT-1 Invoice number (e.g. "RE-2026-1001").' },
        issueDate: {
          type: 'string',
          description: 'BT-2 Invoice issue date in YYYY-MM-DD or YYYYMMDD format.',
        },
        typeCode: {
          type: 'string',
          description: 'BT-3 UNTDID 1001 type code (default: "380" Commercial Invoice).',
        },
        currencyCode: {
          type: 'string',
          description: 'BT-5 ISO 4217 currency code (default: "EUR").',
        },
        buyerReference: {
          type: 'string',
          description: 'BT-10 Buyer reference / German Leitweg-ID (mandatory for XRechnung).',
        },
        seller: {
          type: 'object',
          required: ['name', 'countryCode'],
          properties: {
            name: { type: 'string', description: 'BT-27 Seller legal name.' },
            vatId: { type: 'string', description: 'BT-31 Seller VAT ID (e.g. "DE298765432").' },
            street: { type: 'string', description: 'BT-35 Seller street line.' },
            postalCode: { type: 'string', description: 'BT-38 Seller postal code.' },
            city: { type: 'string', description: 'BT-37 Seller city.' },
            countryCode: { type: 'string', description: 'BT-40 ISO 3166-1 alpha-2 country code.' },
            electronicAddress: { type: 'string', description: 'BT-34 Seller electronic address.' },
            electronicAddressScheme: { type: 'string', description: 'BT-34 schemeID (default: "EM").' },
            contact: {
              type: 'object',
              description: 'BG-6 Seller contact (all 3 fields required for German XRechnung BR-DE-2).',
              properties: {
                name: { type: 'string', description: 'BT-41 Contact name.' },
                phone: { type: 'string', description: 'BT-42 Contact telephone.' },
                email: { type: 'string', description: 'BT-43 Contact email.' },
              },
            },
          },
        },
        buyer: {
          type: 'object',
          required: ['name', 'countryCode'],
          properties: {
            name: { type: 'string', description: 'BT-44 Buyer legal name.' },
            vatId: { type: 'string', description: 'BT-48 Buyer VAT ID.' },
            street: { type: 'string', description: 'BT-50 Buyer street line.' },
            postalCode: { type: 'string', description: 'BT-53 Buyer postal code.' },
            city: { type: 'string', description: 'BT-52 Buyer city.' },
            countryCode: { type: 'string', description: 'BT-55 ISO 3166-1 alpha-2 country code.' },
            electronicAddress: { type: 'string', description: 'BT-49 Buyer electronic address.' },
            electronicAddressScheme: { type: 'string', description: 'BT-49 schemeID (default: "EM").' },
          },
        },
        payment: {
          type: 'object',
          properties: {
            meansCode: { type: 'string', description: 'BT-81 Payment means code (e.g. "58" SEPA credit transfer).' },
            iban: { type: 'string', description: 'BT-84 Payee IBAN.' },
            bic: { type: 'string', description: 'BT-86 Payee BIC.' },
            paymentTerms: { type: 'string', description: 'BT-20 Payment terms description.' },
            dueDate: { type: 'string', description: 'BT-9 Due date (YYYY-MM-DD or YYYYMMDD).' },
          },
        },
        prepaidAmount: {
          type: ['number', 'string'],
          description: 'BT-113 Optional prepaid amount deducted from grand total.',
        },
        allowancesCharges: {
          type: 'array',
          description: 'Optional document-level allowances (isCharge=false) or charges (isCharge=true).',
          items: {
            type: 'object',
            required: ['isCharge', 'amount', 'taxRatePercent'],
            properties: {
              isCharge: { type: 'boolean' },
              amount: { type: ['number', 'string'] },
              taxCategoryCode: { type: 'string' },
              taxRatePercent: { type: ['number', 'string'] },
              reason: { type: 'string' },
            },
          },
        },
        lines: {
          type: 'array',
          minItems: 1,
          description: 'BG-25 Invoice line items.',
          items: {
            type: 'object',
            required: ['name', 'quantity', 'netPrice', 'taxRatePercent'],
            properties: {
              id: { type: 'string', description: 'BT-126 Line ID (defaults to 1-based index).' },
              name: { type: 'string', description: 'BT-153 Item name.' },
              quantity: { type: ['number', 'string'], description: 'BT-129 Invoiced quantity.' },
              unitCode: { type: 'string', description: 'BT-130 UN/ECE Rec 20 unit code (default: "C62").' },
              netPrice: { type: ['number', 'string'], description: 'BT-146 Net unit price.' },
              lineNetAmount: {
                type: ['number', 'string'],
                description: 'BT-131 Optional explicit line net amount (auto-computed in cents if omitted).',
              },
              taxCategoryCode: { type: 'string', description: 'BT-151 VAT category code (default: "S").' },
              taxRatePercent: { type: ['number', 'string'], description: 'BT-152 VAT rate percentage (e.g. 19).' },
            },
          },
        },
      },
    },
  },
  {
    name: 'explain_en16931_rule',
    description:
      'Look up deterministic rule definitions, semantic BT/BG term mappings, CII/UBL XML paths, formulas, and fix guidance from the FacturCheck EN 16931 & German XRechnung (BR-DE-*) rule catalog.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ruleId: {
          type: 'string',
          description: 'Exact or partial rule ID (e.g. "BR-CO-15", "BR-S-08", "BR-DE-15", "BR-IBAN-01").',
        },
        query: {
          type: 'string',
          description: 'Free-text keyword search across rule titles, BT terms, and guidance (e.g. "Leitweg", "IBAN", "BT-112").',
        },
        category: {
          type: 'string',
          enum: ['all', 'security', 'mandatory', 'calculation', 'vat', 'format', 'german_xrechnung'],
          description: 'Optional category filter.',
        },
      },
    },
  },
];

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Tool arguments must be a JSON object.');
  }
  return input as Record<string, unknown>;
}

export function handleToolCall(name: string, rawArgs: unknown): McpToolCallResult {
  try {
    switch (name) {
      case 'validate_en16931_xml': {
        const args = asRecord(rawArgs);
        if (typeof args.xml !== 'string' || !args.xml.trim()) {
          return {
            isError: true,
            content: [{ type: 'text', text: 'Invalid arguments: "xml" must be a non-empty string.' }],
          };
        }
        const germanXRechnung =
          typeof args.germanXRechnung === 'boolean' ? args.germanXRechnung : undefined;
        const result = validateEn16931Xml(args.xml, { germanXRechnung });

        const payload = {
          valid: result.valid,
          syntax: result.syntax,
          profile: result.profile,
          germanXRechnungApplied: result.germanXRechnungApplied,
          errorCount: result.errorCount,
          warningCount: result.warningCount,
          rulesEvaluated: result.rulesEvaluated,
          summary: result.invoice
            ? {
                invoiceNumber: result.invoice.invoiceNumber ?? null,
                issueDate: result.invoice.issueDate ?? null,
                typeCode: result.invoice.typeCode ?? null,
                currencyCode: result.invoice.currencyCode ?? null,
                buyerReference: result.invoice.buyerReference ?? null,
                sellerName: result.invoice.seller.name ?? null,
                sellerVatId: result.invoice.seller.vatId ?? null,
                buyerName: result.invoice.buyer.name ?? null,
                iban: result.invoice.payment.iban ?? null,
                lineCount: result.invoice.lines.length,
                totals: {
                  bt106LineExtension:
                    result.invoice.totals.lineExtensionAmountCents !== null
                      ? formatCents(result.invoice.totals.lineExtensionAmountCents)
                      : null,
                  bt109TaxBasis:
                    result.invoice.totals.taxBasisTotalAmountCents !== null
                      ? formatCents(result.invoice.totals.taxBasisTotalAmountCents)
                      : null,
                  bt110TaxTotal:
                    result.invoice.totals.taxTotalAmountCents !== null
                      ? formatCents(result.invoice.totals.taxTotalAmountCents)
                      : null,
                  bt112GrandTotal:
                    result.invoice.totals.grandTotalAmountCents !== null
                      ? formatCents(result.invoice.totals.grandTotalAmountCents)
                      : null,
                  bt115DuePayable:
                    result.invoice.totals.duePayableAmountCents !== null
                      ? formatCents(result.invoice.totals.duePayableAmountCents)
                      : null,
                },
              }
            : null,
          issues: result.issues,
        };

        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      }

      case 'generate_zugferd_xml': {
        const args = asRecord(rawArgs) as unknown as GenerateInvoiceInput;
        const generated = generateEn16931CiiXml(args);
        const payload = {
          valid: generated.validation.valid,
          errorCount: generated.validation.errorCount,
          warningCount: generated.validation.warningCount,
          totals: generated.totals,
          issues: generated.validation.issues,
          xml: generated.xml,
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      }

      case 'explain_en16931_rule': {
        const args = rawArgs ? asRecord(rawArgs) : {};
        const ruleId = typeof args.ruleId === 'string' ? args.ruleId : undefined;
        const query = typeof args.query === 'string' ? args.query : undefined;
        const category =
          typeof args.category === 'string'
            ? (args.category as RuleCategory | 'all')
            : undefined;

        const matches = searchRules({ ruleId, query, category });
        const payload = {
          totalCatalogRules: RULE_CATALOG.length,
          matchCount: matches.length,
          rules: matches,
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      }

      default:
        return {
          isError: true,
          content: [{ type: 'text', text: `Unknown tool: "${name}".` }],
        };
    }
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: `Tool execution failed: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }
}
