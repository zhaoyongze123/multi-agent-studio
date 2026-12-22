# Sales Audit Rules

- Every audit JSON output MUST include `"audit_rule_version": "2026-Q4"`.
- Monetary fields (`gross_total`, `tax_13pct`, `net_total`) MUST be rounded to 2 decimal places as numbers.
- Do not modify the input CSV file.
