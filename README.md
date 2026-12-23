# FacturCheck MCP — Deterministic EN 16931, ZUGFeRD 2.3 & XRechnung 3.0 Validator, Generator & MCP Server

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![npm version](https://img.shields.io/npm/v/facturcheck-mcp.svg)](https://www.npmjs.com/package/facturcheck-mcp)
[![Standard: EN 16931](https://img.shields.io/badge/EN%2016931-ZUGFeRD%202.3%20%7C%20XRechnung%203.0-0f766e.svg)](https://lightkittools.site/facturcheck/)
[![MCP: stdio](https://img.shields.io/badge/MCP-stdio%20Server-1d4ed8.svg)](#quick-start-mcp-clients)
[![Zhangxiancheng63/facturcheck-mcp MCP server](https://glama.ai/mcp/servers/Zhangxiancheng63/facturcheck-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Zhangxiancheng63/facturcheck-mcp)
[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/zhangxiancheng63/facturcheck-mcp)
[![Serverdex](https://img.shields.io/badge/Serverdex-Listed-2563eb.svg)](https://serverdex.io/server/io-github-zhangxiancheng63-facturcheck-mcp)
[![Awesome E-Invoicing](https://img.shields.io/badge/Awesome-E--Invoicing-0f766e.svg)](https://github.com/facturxapi/awesome-einvoicing)

**FacturCheck MCP** is a **100% deterministic, zero-runtime-LLM, integer-cent** European e-invoicing compliance engine and Model Context Protocol (MCP) server built in strict TypeScript.

- **Try online (zero-upload, GDPR-safe browser validator):** [https://lightkittools.site/facturcheck/](https://lightkittools.site/facturcheck/)
- **Live Hosted Remote MCP (Streamable HTTP, zero install):** `https://api.lightkittools.site/mcp` (free sandbox up to 32 KB; [OpenAPI 3.1 REST API](https://api.lightkittools.site/openapi.yaml))
- **Top 15 EN 16931 & XRechnung error codes reference:** [https://lightkittools.site/facturcheck/errors/](https://lightkittools.site/facturcheck/errors/)
- **German XRechnung 3.0 & ZUGFeRD 2.3 Error Guides (20 DE pages, 2027 B2B mandate):** [https://lightkittools.site/facturcheck/de/](https://lightkittools.site/facturcheck/de/)
- **OpenPeppol BIS Billing 3.1.0 (Feb 22, 2027) Breaking-Change Preview (`PEPPOL-COMMON-R043`):** [https://lightkittools.site/facturcheck/peppol-3-1-migration/](https://lightkittools.site/facturcheck/peppol-3-1-migration/)
- **RapidAPI Hub:** [https://rapidapi.com/xianchengzhang/api/facturcheck-en-16931-api](https://rapidapi.com/xianchengzhang/api/facturcheck-en-16931-api)
- **Pricing ($14 One-Time 30-Day Emergency Pass · $29/mo Pro API & Hosted MCP · $29/$79 Peppol 3.1.0 Audit):** [https://lightkittools.site/facturcheck/buy.html](https://lightkittools.site/facturcheck/buy.html)

---

## Why Deterministic Validation Matters

LLMs hallucinate arithmetic, silently drift on VAT rounding, and cannot safely parse untrusted invoice XML without risking prompt injection or XXE attacks. FacturCheck keeps AI agents out of the compliance hot path:

- **Zero Runtime LLM Calls:** Every check, calculation, and XML generation step is pure deterministic TypeScript — reproducible, auditable, and instant (< 5 ms per invoice).
- **Integer-Cent & BigInt Math:** All monetary values (`BT-106`..`BT-117`, `BT-131`, `BT-146`) are parsed as exact integer cents and rounded with BigInt half-away-from-zero arithmetic — zero IEEE 754 floating-point drift.
- **Anti-XXE Hardened XML Parser (`SEC-XXE-01`):** Unconditionally rejects `<!DOCTYPE>`, `<!ENTITY>`, inline DTD declarations, and undeclared custom entity references before parsing, blocking XXE file disclosure and Billion Laughs DoS payloads.
- **Dual Syntax Auto-Detection:** Supports **UN/CEFACT CII** (`CrossIndustryInvoice` — ZUGFeRD 2.3 / Factur-X 1.07 / XRechnung CII) and **OASIS UBL 2.1** (`Invoice` & `CreditNote` — XRechnung 3.0 UBL / Peppol BIS 3.0).

---

## 36 Deterministic Rules (EN 16931 + German XRechnung 3.0)

| Category | Rules Covered |
| :--- | :--- |
| **Security (`1`)** | `SEC-XXE-01` (DTD / `<!ENTITY>` / custom-entity XXE prohibition) |
| **Mandatory Header & Lines (`15`)** | `BR-01`..`BR-08`, `BR-10`, `BR-12`..`BR-16`, `BR-21` |
| **Integer-Cent Reconciliation (`5`)** | `BR-CO-10` (line sum = BT-106), `BR-CO-13` (tax basis = BT-106 - BT-107 + BT-108), `BR-CO-14` (VAT sum), `BR-CO-15` (grand total), `BR-CO-16` (due payable) |
| **VAT Breakdown & Rates (`3`)** | `BR-CO-18` (BG-23 required), `BR-S-08` (standard-rated taxable basis & VAT arithmetic), `BR-Z-09` (zero/exempt/reverse-charge categories `Z`, `E`, `AE`, `K`, `G`, `O`) |
| **XML & ISO Format Checks (`6`)** | `XML-01` (well-formed CII/UBL root), `BR-03-FMT` (calendar date & CII `format="102"`), `BR-09` & `BR-11` (ISO 3166-1 alpha-2 country codes), `BR-IBAN-01` (ISO 13616 Mod-97 checksum), `BR-VAT-01` (VAT ID format) |
| **German XRechnung 3.0 (`6`)** | `BR-DE-1` (payment terms or due date), `BR-DE-2` (seller contact `BT-41`/`42`/`43`), `BR-DE-15` (BuyerReference / Leitweg-ID), `BR-DE-17` (allowed UNTDID 1001 codes), `BR-DE-21` (KoSIT XRechnung URN), `BR-DE-23-a` (SEPA credit transfer IBAN) |

> Need quick fixes for common KoSIT / ZUGFeRD rejections? Browse the **[Top 15 EN 16931 & XRechnung Error Codes Guide](https://lightkittools.site/facturcheck/errors/)**.

---

## Exposed MCP Tools

1. **`validate_en16931_xml`**
   - Validates CII (`CrossIndustryInvoice`) or UBL 2.1 (`Invoice` / `CreditNote`) XML against all 36 rules.
   - Auto-enables German XRechnung (`BR-DE-*`) when `BT-24` contains `xrechnung`, or when `germanXRechnung: true` is passed.
   - Returns structured validation status, extracted invoice summary (`BT-1`..`BT-115`), and exact expected vs. actual values for every failing rule.

2. **`generate_zugferd_xml`**
   - Generates XML-escaped UN/CEFACT CII XML for **ZUGFeRD 2.3 / Factur-X 1.07** (`zugferd_en16931`) or **XRechnung 3.0 CII** (`xrechnung_3_0`) from structured JSON.
   - Computes all totals and VAT breakdowns in integer cents and automatically self-validates the generated XML before returning.

3. **`explain_en16931_rule`**
   - Queries the built-in 36-rule catalog by exact/partial `ruleId` (e.g. `BR-CO-15`, `BR-DE-15`), `category` (`security`, `mandatory`, `calculation`, `vat`, `format`, `german_xrechnung`), or free-text `query` (e.g. `Leitweg`, `IBAN`, `BT-112`), returning CII/UBL XPaths, formulas, and fix guidance.

---

## Quick Start (MCP Clients)

### Option 1: Zero-Install via `npx` (official npm package)

Add to **Claude Desktop** (`claude_desktop_config.json`) or **Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "facturcheck": {
      "command": "npx",
      "args": ["-y", "facturcheck-mcp"]
    }
  }
}
```

Or test directly from your terminal:

```bash
npx -y facturcheck-mcp
```

### Option 2: Run from Local Clone via `node`

```bash
git clone https://github.com/Zhangxiancheng63/facturcheck-mcp.git
cd facturcheck-mcp
npm install
npm run build
```

Then point your MCP client to the compiled stdio entrypoint:

```json
{
  "mcpServers": {
    "facturcheck": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/facturcheck-mcp/dist-mcp/mcp/server.js"]
    }
  }
}
```

---

## Programmatic TypeScript / Node.js Core

Install directly from GitHub:

```bash
npm install github:Zhangxiancheng63/facturcheck-mcp
```

Then import the deterministic engine directly without MCP:

```ts
import {
  validateEn16931Xml,
  generateEn16931CiiXml,
  DEFAULT_GENERATOR_INPUT,
} from 'facturcheck-mcp';

const generated = generateEn16931CiiXml(DEFAULT_GENERATOR_INPUT);
const report = validateEn16931Xml(generated.xml, { germanXRechnung: true });

console.log(report.valid, report.errorCount, report.rulesEvaluated);
```

## Development & Verification

```bash
npm install
npm run typecheck
npm test
npm run build
```

## Online Tools & Commercial Support

- **Free Browser Validator (Zero Upload / GDPR Safe):** [https://lightkittools.site/facturcheck/](https://lightkittools.site/facturcheck/) — validate XML, generate ZUGFeRD/XRechnung CII invoices, and export JSON/HTML audit reports 100% client-side.
- **Top 15 Error Codes Reference:** [https://lightkittools.site/facturcheck/errors/](https://lightkittools.site/facturcheck/errors/)
- **Pro API & Hosted MCP ($29/mo):** [https://lightkittools.site/facturcheck/buy.html](https://lightkittools.site/facturcheck/buy.html) — batch REST API, managed remote MCP endpoint, and priority compliance updates for ERP/SaaS teams.

## License

MIT © 2026 [LightKit Tools](./LICENSE)

## MCP Directory & Online Inspector

Listed for discovery in the [Glama MCP Servers](https://glama.ai/mcp/servers) directory — inspect tool schemas and test MCP servers interactively with [Glama MCP Inspector](https://glama.ai/mcp/inspector).
