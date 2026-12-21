import { formatCents } from './money.js';
import type { ValidationResult } from './types.js';

function escapeHtml(value: string | undefined | null): string {
  if (!value) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportValidationReportJson(result: ValidationResult): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      engine: 'FacturCheck Deterministic EN 16931 Engine v1.0.0',
      ...result,
    },
    null,
    2
  );
}

export function exportValidationReportHtml(
  result: ValidationResult,
  sourceLabel = 'Uploaded Invoice XML'
): string {
  const statusColor = result.valid ? '#047857' : '#be123c';
  const statusBg = result.valid ? '#ecfdf5' : '#fff1f2';
  const statusText = result.valid ? 'COMPLIANT (PASS)' : 'NON-COMPLIANT (FAIL)';
  const inv = result.invoice;

  const formatMoney = (cents: number | null | undefined, currency?: string) => {
    if (cents === null || cents === undefined) return '—';
    return `${formatCents(cents)}${currency ? ` ${currency}` : ''}`;
  };

  const issuesHtml =
    result.issues.length === 0
      ? `<p style="color:#047857;font-weight:600;padding:14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;">All ${result.rulesEvaluated} deterministic rules passed with zero errors and zero warnings.</p>`
      : `<table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;border-bottom:2px solid #cbd5e1;">
              <th style="padding:10px 8px;">Rule</th>
              <th style="padding:10px 8px;">Term</th>
              <th style="padding:10px 8px;">Severity</th>
              <th style="padding:10px 8px;">Diagnostic &amp; Fix Hint</th>
            </tr>
          </thead>
          <tbody>
            ${result.issues
              .map(
                (issue) => `<tr style="border-bottom:1px solid #e2e8f0;vertical-align:top;">
                  <td style="padding:10px 8px;font-family:monospace;font-weight:700;white-space:nowrap;">${escapeHtml(issue.ruleId)}</td>
                  <td style="padding:10px 8px;font-family:monospace;white-space:nowrap;">${escapeHtml(issue.btTerm)}</td>
                  <td style="padding:10px 8px;">
                    <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;text-transform:uppercase;background:${issue.severity === 'error' ? '#ffe4e6' : '#fef3c7'};color:${issue.severity === 'error' ? '#be123c' : '#b45309'};">${escapeHtml(issue.severity)}</span>
                  </td>
                  <td style="padding:10px 8px;">
                    <div style="font-weight:600;color:#0f172a;margin-bottom:4px;">${escapeHtml(issue.message)}</div>
                    <div style="font-size:12px;color:#475569;margin-bottom:4px;">
                      <strong>Expected:</strong> <code>${escapeHtml(issue.expected)}</code> &nbsp;|&nbsp;
                      <strong>Actual:</strong> <code>${escapeHtml(issue.actual)}</code>
                    </div>
                    <div style="font-size:12px;color:#0f4c81;background:#f8fafc;padding:6px 8px;border-left:3px solid #0f4c81;">
                      <strong>Fix:</strong> ${escapeHtml(issue.fixHint)}
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FacturCheck Compliance Report — ${escapeHtml(inv?.invoiceNumber ?? sourceLabel)}</title>
</head>
<body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#f8fafc;margin:0;padding:32px;">
  <div style="max-width:960px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:28px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e2e8f0;padding-bottom:16px;margin-bottom:20px;">
      <div>
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;color:#475569;text-transform:uppercase;">FacturCheck · Deterministic EN 16931 Audit Report</div>
        <h1 style="margin:6px 0 4px;font-size:22px;">${escapeHtml(inv?.invoiceNumber ?? sourceLabel)}</h1>
        <div style="font-size:13px;color:#64748b;">Generated locally (zero data uploaded) · ${escapeHtml(new Date().toISOString())}</div>
      </div>
      <div style="padding:8px 14px;border-radius:6px;font-weight:700;font-size:13px;background:${statusBg};color:${statusColor};border:1px solid ${statusColor};">
        ${statusText}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px;">
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Syntax / Profile</div>
        <div style="font-weight:700;font-size:14px;margin-top:4px;">${escapeHtml(result.syntax)} · ${escapeHtml(result.profile)}</div>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Errors / Warnings</div>
        <div style="font-weight:700;font-size:14px;margin-top:4px;">${result.errorCount} errors · ${result.warningCount} warnings</div>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;">German XRechnung</div>
        <div style="font-weight:700;font-size:14px;margin-top:4px;">${result.germanXRechnungApplied ? 'BR-DE-* Enforced' : 'Standard EN 16931'}</div>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Grand Total (BT-112)</div>
        <div style="font-weight:700;font-size:14px;margin-top:4px;font-family:monospace;">${escapeHtml(formatMoney(inv?.totals.grandTotalAmountCents, inv?.currencyCode))}</div>
      </div>
    </div>

    ${
      inv
        ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px;font-size:13px;">
            <div style="border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
              <div style="font-weight:700;margin-bottom:6px;color:#334155;">Parties &amp; Identifiers</div>
              <div><strong>Seller (BT-27):</strong> ${escapeHtml(inv.seller.name ?? '—')} (${escapeHtml(inv.seller.countryCode ?? '—')})</div>
              <div><strong>Seller VAT (BT-31):</strong> <code>${escapeHtml(inv.seller.vatId ?? '—')}</code></div>
              <div><strong>Buyer (BT-44):</strong> ${escapeHtml(inv.buyer.name ?? '—')} (${escapeHtml(inv.buyer.countryCode ?? '—')})</div>
              <div><strong>Buyer Ref / Leitweg (BT-10):</strong> <code>${escapeHtml(inv.buyerReference ?? '—')}</code></div>
              <div><strong>IBAN (BT-84):</strong> <code>${escapeHtml(inv.payment.iban ?? '—')}</code></div>
            </div>
            <div style="border:1px solid #e2e8f0;border-radius:6px;padding:12px;">
              <div style="font-weight:700;margin-bottom:6px;color:#334155;">Monetary Summary (Integer Cents)</div>
              <div><strong>Lines Net (BT-106):</strong> <code>${escapeHtml(formatMoney(inv.totals.lineExtensionAmountCents, inv.currencyCode))}</code></div>
              <div><strong>Tax Basis (BT-109):</strong> <code>${escapeHtml(formatMoney(inv.totals.taxBasisTotalAmountCents, inv.currencyCode))}</code></div>
              <div><strong>Total VAT (BT-110):</strong> <code>${escapeHtml(formatMoney(inv.totals.taxTotalAmountCents, inv.currencyCode))}</code></div>
              <div><strong>Grand Total (BT-112):</strong> <code>${escapeHtml(formatMoney(inv.totals.grandTotalAmountCents, inv.currencyCode))}</code></div>
              <div><strong>Amount Due (BT-115):</strong> <code>${escapeHtml(formatMoney(inv.totals.duePayableAmountCents, inv.currencyCode))}</code></div>
            </div>
          </div>`
        : ''
    }

    <h2 style="font-size:16px;margin:0 0 12px;">Rule Diagnostics (${result.issues.length})</h2>
    ${issuesHtml}
  </div>
</body>
</html>`;
}
