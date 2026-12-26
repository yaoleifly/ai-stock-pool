"""把管理员在股票列表里点了「入池」的股票写进 stock-pool.csv。

每日任务在跑主动发现之前先跑这个。名单在 monk-server 的 /me/api/invest/pool-adds（只有代码和板块这类公开信息）。
拿不到名单就什么都不改，下次再写；只加不删。
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request

from discovery_engine import WEB_DIR, clean_text, read_csv_rows, write_csv_rows

ADDS_URL = "https://monk.party/me/api/invest/pool-adds"
POOL_FILE = WEB_DIR / "stock-pool.csv"
FIELDS = ["ticker", "company", "market", "category", "sector", "chain_layer", "role", "key_focus", "source", "status", "evidence_level", "market_state", "added_date"]
TICKER = {"美股": re.compile(r"[A-Z][A-Z0-9.\-]{0,9}"), "A股": re.compile(r"\d{6}\.(SS|SZ|BJ)")}
MAX_PER_RUN = 20


def fetch_adds(url: str = ADDS_URL) -> list[dict[str, object]]:
    request = urllib.request.Request(url, headers={"User-Agent": "ai-stock-pool/1", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=20) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if payload.get("success") is not True or not isinstance(payload.get("items"), list):
        raise ValueError("名单格式不对")
    return payload["items"]


def merge(rows: list[dict[str, str]], adds: list[dict[str, object]]) -> list[dict[str, object]]:
    """返回要新加的行：格式不对的、已经在池里的跳过。"""
    have = {row["ticker"] for row in rows}
    layers = {row["chain_layer"] for row in rows}
    out: list[dict[str, object]] = []
    for item in adds:
        if not isinstance(item, dict):
            continue
        row = {field: clean_text(item.get(field, ""), 160) for field in FIELDS}
        # 表格软件会把 = + - @ 开头的格子当公式
        if any(value[:1] in "=+-@" for value in row.values() if value):
            continue
        pattern = TICKER.get(str(row["market"]))
        if not pattern or not pattern.fullmatch(str(row["ticker"])) or row["ticker"] in have:
            continue
        if not row["company"] or not row["category"] or row["chain_layer"] not in layers:
            continue
        have.add(row["ticker"])
        out.append({**row, "status": "待评级", "evidence_level": "", "market_state": ""})
        if len(out) >= MAX_PER_RUN:
            break
    return out


def main() -> int:
    try:
        adds = fetch_adds()
    except Exception as error:  # noqa: BLE001 - 名单拿不到不能挡住每日更新
        print(f"入池名单没拿到，这次不改股票池：{error}", file=sys.stderr)
        return 0
    rows = read_csv_rows(POOL_FILE)
    new = merge(rows, adds)
    if new:
        write_csv_rows(POOL_FILE, FIELDS, [*rows, *new])
    print("新入池：" + ("、".join(str(row["ticker"]) for row in new) or "没有"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
