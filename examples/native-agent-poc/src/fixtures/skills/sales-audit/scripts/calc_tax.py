import csv
import json
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: calc_tax.py <csv_path>")
    csv_path = Path(sys.argv[1])
    gross_total = 0.0
    row_count = 0
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            qty = float(row["qty"])
            unit_price = float(row["unit_price"])
            gross_total += qty * unit_price
            row_count += 1

    gross_total = round(gross_total, 2)
    tax_13pct = round(gross_total * 0.13, 2)
    net_total = round(gross_total - tax_13pct, 2)
    print(
        json.dumps(
            {
                "row_count": row_count,
                "gross_total": gross_total,
                "tax_13pct": tax_13pct,
                "net_total": net_total,
            }
        )
    )


if __name__ == "__main__":
    main()
