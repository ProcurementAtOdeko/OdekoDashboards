#!/usr/bin/env python3
"""Build data.json for the DCA1 Caffe Nero exit dashboard.

Reads the same DCA1 sales export as the sales tracker and splits every line
into Caffe Nero vs everyone else. The "everyone else" side is run through the
sales tracker's own aggregate(), so its units, revenue, customers and 4-week
trends are computed exactly as the market pages compute them -- just without
Caffe Nero. Caffe Nero's units and revenue are then laid against each item,
including the SKUs only Caffe Nero buys, which are the ones most exposed when
it leaves.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
TRACKER_BUILD = os.path.join(HERE, "..", "..", "sales-tracker", "scripts", "build_data.py")

# Reuse the sales tracker's column handling and aggregation, so a Looker
# rename fixed there is fixed here too.
_spec = importlib.util.spec_from_file_location("tracker_build", TRACKER_BUILD)
tb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tb)

WAREHOUSE = "DCA1"
SPREADSHEET_ID = tb.STATIC_SOURCES[WAREHOUSE]
SHEET_RANGE = "A1:Z"
# Every Caffe Nero location is named "Caffe Nero Inc : <address>".
EXITING = "Caffe Nero"
EXITING_PATTERN = re.compile(r"^\s*caff[eé]\s+nero\b", re.IGNORECASE)
# The exiting customer's share of an item's revenue above which the item is
# flagged as dependent on it.
DEPENDENT_SHARE = 0.5


def is_exiting(customer_name):
    return bool(EXITING_PATTERN.match(customer_name or ""))


def split_rows(rows):
    """Header plus the lines for each side; lines for other warehouses dropped."""
    header = rows[0]
    col = {name: i for i, name in enumerate(header)}
    c_cust = tb.find_col(col, tb.COL_CUSTOMER)
    c_wh = tb.find_col(col, tb.COL_WAREHOUSE)
    if c_cust is None or c_wh is None:
        raise ValueError(f"missing customer/warehouse columns; header is {header}")
    c_name = tb.find_col(col, tb.COL_ITEM_NAME)
    c_uuid = tb.find_col(col, tb.COL_ITEM_UUID)
    lines = []
    for r in rows[1:]:
        r = r + [""] * (len(header) - len(r))
        if r[c_wh] == WAREHOUSE:
            lines.append(r)
    # A few legacy lines carry no item uuid. The tracker gives them the uuid
    # their name most often appears with across the WHOLE export; settle that
    # before splitting, or each side votes on its own and one item can land
    # under two keys.
    votes = defaultdict(lambda: defaultdict(int))
    for r in lines:
        if r[c_uuid].strip() and r[c_name].strip():
            votes[r[c_name].strip()][r[c_uuid].strip()] += 1
    for r in lines:
        if not r[c_uuid].strip():
            v = votes.get(r[c_name].strip())
            if v:
                r[c_uuid] = max(v, key=v.get)
    exiting, others = [], []
    for r in lines:
        (exiting if is_exiting(r[c_cust]) else others).append(r)
    return header, exiting, others


def exiting_by_item(header, rows):
    """Units, revenue and locations the exiting customer accounts for, per item."""
    col = {name: i for i, name in enumerate(header)}
    c = {k: tb.find_col(col, v) for k, v in {
        "name": tb.COL_ITEM_NAME, "brand": tb.COL_BRAND, "uuid": tb.COL_ITEM_UUID,
        "cust": tb.COL_ACCOUNT_UUID, "custname": tb.COL_CUSTOMER, "date": tb.COL_DATE,
        "qty": tb.COL_QTY, "conv": tb.COL_CONVERSION, "amount": tb.COL_SO_AMOUNT,
    }.items()}
    out = defaultdict(lambda: {"units": 0.0, "revenue": 0.0, "lines": 0,
                               "locations": set(), "name": "", "brand": "",
                               "lastOrder": None})
    weekly = defaultdict(lambda: {"units": 0.0, "revenue": 0.0})
    for r in rows:
        qty = tb.parse_num(r[c["qty"]])
        d = tb.parse_date(r[c["date"]])
        if qty is None or d is None:
            continue
        conv = tb.parse_num(r[c["conv"]]) or 1.0
        units = qty / conv
        amount = (tb.parse_num(r[c["amount"]]) or 0.0) if c["amount"] is not None else 0.0
        name = r[c["name"]].strip()
        key = r[c["uuid"]].strip() or ("n:" + name)
        e = out[key]
        e["name"] = e["name"] or name
        e["brand"] = e["brand"] or r[c["brand"]].strip()
        e["units"] += units
        e["revenue"] += amount
        e["lines"] += 1
        e["locations"].add(r[c["cust"]].strip() or r[c["custname"]].strip())
        if e["lastOrder"] is None or d > e["lastOrder"]:
            e["lastOrder"] = d
        wk = tb.week_start(d)
        weekly[wk]["units"] += units
        weekly[wk]["revenue"] += amount
    return out, weekly


def build(rows):
    header, exiting_rows, other_rows = split_rows(rows)
    if not exiting_rows:
        raise ValueError(f"no {EXITING} lines found for {WAREHOUSE}")
    others, _ = tb.aggregate([header] + other_rows, WAREHOUSE)
    cn_items, cn_weekly = exiting_by_item(header, exiting_rows)

    # Merge: every item either side sells. Items match on uuid, falling back
    # to name for the few legacy lines without one.
    items = {}
    for it in others["items"]:
        items[it["uuid"]] = {
            "uuid": it["uuid"], "name": it["name"], "brand": it["brand"],
            "otherUnits": it["units"], "otherRevenue": it.get("revenue", 0.0),
            "otherLines": it["lines"], "otherCustomers": it["customers"],
            "trend": it["trend"], "trendDelta": it["trendDelta"], "trendDir": it["trendDir"],
            "otherLastOrder": it["lastOrder"],
            "cnUnits": 0.0, "cnRevenue": 0.0, "cnLines": 0, "cnLocations": 0,
            "cnLastOrder": None,
        }
    by_name = {v["name"].strip(): k for k, v in items.items()}
    for key, e in cn_items.items():
        k = key if key in items else by_name.get(e["name"], key)
        row = items.get(k)
        if row is None:
            # Only Caffe Nero buys it: nothing left once they go.
            row = items[k] = {
                "uuid": key, "name": e["name"], "brand": e["brand"],
                "otherUnits": 0.0, "otherRevenue": 0.0, "otherLines": 0,
                "otherCustomers": 0, "trend": [0.0] * len(others["trendWeeks"]),
                "trendDelta": 0.0, "trendDir": "flat", "otherLastOrder": None,
                "cnUnits": 0.0, "cnRevenue": 0.0, "cnLines": 0, "cnLocations": 0,
                "cnLastOrder": None,
            }
        row["cnUnits"] += e["units"]
        row["cnRevenue"] += e["revenue"]
        row["cnLines"] += e["lines"]
        row["cnLocations"] += len(e["locations"])
        row["cnLastOrder"] = tb.iso(e["lastOrder"])

    out_items = []
    for row in items.values():
        total_rev = row["cnRevenue"] + row["otherRevenue"]
        total_units = row["cnUnits"] + row["otherUnits"]
        row["totalUnits"] = round(total_units, 2)
        row["totalRevenue"] = round(total_rev, 2)
        row["cnShare"] = round(row["cnRevenue"] / total_rev, 4) if total_rev else (
            1.0 if row["cnUnits"] and not row["otherUnits"] else 0.0)
        row["cnOnly"] = row["cnUnits"] > 0 and row["otherUnits"] == 0
        for k in ("cnUnits", "cnRevenue", "otherUnits", "otherRevenue"):
            row[k] = round(row[k], 2)
        out_items.append(row)
    out_items.sort(key=lambda r: -r["cnRevenue"])

    cn_rev = sum(r["cnRevenue"] for r in out_items)
    other_rev = sum(r["otherRevenue"] for r in out_items)
    cn_units = sum(r["cnUnits"] for r in out_items)
    other_units = sum(r["otherUnits"] for r in out_items)
    cn_skus = [r for r in out_items if r["cnUnits"] > 0]
    cn_only = [r for r in out_items if r["cnOnly"]]
    dependent = [r for r in cn_skus if r["cnShare"] >= DEPENDENT_SHARE]
    cn_locations = {loc for e in cn_items.values() for loc in e["locations"]}

    # Weekly revenue/units on each side, for the stacked chart.
    other_weeks = {w["weekStart"]: w for w in others["weeklyTrend"]}
    all_weeks = sorted(set(other_weeks) | {tb.iso(w) for w in cn_weekly})
    weekly = []
    for wk in all_weeks:
        o = other_weeks.get(wk, {})
        c = cn_weekly.get(datetime.strptime(wk, "%Y-%m-%d").date(), {})
        weekly.append({
            "weekStart": wk,
            "otherUnits": round(o.get("units", 0.0), 1),
            "otherRevenue": round(o.get("revenue", 0.0), 2),
            "cnUnits": round(c.get("units", 0.0), 1),
            "cnRevenue": round(c.get("revenue", 0.0), 2),
        })

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "warehouse": WAREHOUSE,
        "exiting": EXITING,
        "hasRevenue": others["hasRevenue"],
        "dependentShare": DEPENDENT_SHARE,
        "dateRange": others["dateRange"],
        "trendWeeks": others["trendWeeks"],
        "summary": {
            "totalRevenue": round(cn_rev + other_rev, 2),
            "cnRevenue": round(cn_rev, 2),
            "otherRevenue": round(other_rev, 2),
            "totalUnits": round(cn_units + other_units, 1),
            "cnUnits": round(cn_units, 1),
            "otherUnits": round(other_units, 1),
            "cnLocations": len(cn_locations),
            "otherCustomers": others["summary"]["customerCount"],
            "cnSkus": len(cn_skus),
            "cnOnlySkus": len(cn_only),
            "cnOnlyRevenue": round(sum(r["cnRevenue"] for r in cn_only), 2),
            "dependentSkus": len(dependent),
            "dependentCnRevenue": round(sum(r["cnRevenue"] for r in dependent), 2),
        },
        "weekly": weekly,
        "items": out_items,
        # Everyone who stays, exactly as the sales tracker reports them.
        "customers": others["customers"],
    }


def main(out_path):
    raw = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON")
    if not raw:
        sys.exit("GOOGLE_SERVICE_ACCOUNT_JSON env var not set")
    creds = tb.service_account.Credentials.from_service_account_info(
        json.loads(raw), scopes=tb.SCOPES
    )
    sheets = tb.build("sheets", "v4", credentials=creds, cache_discovery=False)
    rows = (
        sheets.spreadsheets().values()
        .get(spreadsheetId=SPREADSHEET_ID, range=SHEET_RANGE)
        .execute().get("values", [])
    )
    if not rows:
        # Looker rewrites the export in place; keep the last good file.
        sys.exit("DCA1 export returned no rows; keeping previous data.json")
    data = build(rows)
    # Same partial-read guard as the tracker: a much smaller export is a read
    # that landed mid-rewrite, not a real collapse in volume.
    if os.path.exists(out_path):
        try:
            with open(out_path) as f:
                prev = json.load(f)["summary"]["totalUnits"]
            if prev and data["summary"]["totalUnits"] < tb.PARTIAL_READ_RATIO * prev:
                sys.exit(f"partial export ({data['summary']['totalUnits']} units vs {prev}); "
                         "keeping previous data.json")
        except (OSError, KeyError, ValueError):
            pass
    with open(out_path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    s = data["summary"]
    print(f"{EXITING}: ${s['cnRevenue']:,.0f} of ${s['totalRevenue']:,.0f} "
          f"({s['cnRevenue'] / s['totalRevenue']:.1%}); {s['cnSkus']} SKUs, "
          f"{s['cnOnlySkus']} only they buy; {s['otherCustomers']} other customers")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data.json")
