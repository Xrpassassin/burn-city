"""Infinicity paper desk: local simulation with no network or wallet dependencies."""
import argparse
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal as D, DecimalException, ROUND_DOWN, getcontext
import json
import re
import sqlite3
import sys
from urllib.parse import urlsplit

getcontext().prec = 40
CHAINS = dict(xrpl="XRP", solana="SOL", sui="SUI", ethereum="ETH", base="ETH")
BPS = D(10_000)
BET, DEPTH, DRAWDOWN = D(".10"), D(".01"), D(".08")
QUOTE_AGE, MIN_DEPTH = 120, D("10")       # Depth in the book's native paper currency.
ATOM = D("0.000000000001")


def number(value, *, zero_ok=False):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,16}(?:\.[0-9]{1,12})?", value):
        raise ValueError("use a positive decimal string, max 12 fractional digits")
    result = D(value)
    if result <= 0 and not zero_ok:
        raise ValueError("amount must be positive")
    return result


def key(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9:._-]{0,159}", value):
        raise ValueError("invalid identifier")
    return value


def instant(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", value):
        raise ValueError("expected UTC timestamp YYYY-MM-DDTHH:MM:SSZ")
    return int(datetime.fromisoformat(value[:-1] + "+00:00").timestamp())


def new_book():
    return dict(cash="0", shares={}, positions={}, quotes={}, high="0", paused=False,
                deposits="0", withdrawals="0", fees="0", realized="0", asof=0)


def totals(b):
    shares = sum(map(D, b["shares"].values()), D(0))
    nav = D(b["cash"]) + sum(D(p["units"]) * D(b["quotes"][asset]["price"])
                             for asset, p in b["positions"].items())
    return nav, shares


def current(q, at):
    return q is not None and 0 <= at - q["at"] <= QUOTE_AGE


def quoted_costs(quote):
    costs = quote.get("costs")
    if costs is None:
        return None
    if not isinstance(costs, dict) or set(costs) != {"network", "venue_bps", "asset_bps", "slippage_bps"}:
        raise ValueError("complete fee breakdown required")
    result = {k: number(v, zero_ok=True) for k, v in costs.items()}
    if sum(result[k] for k in ("venue_bps", "asset_bps", "slippage_bps")) >= BPS:
        raise ValueError("quoted variable costs must be below 100% combined")
    return {k: str(v) for k,v in result.items()}


def fill(b, asset, side, at, stop=None):
    q = b["quotes"].get(asset)
    if not current(q, at) or D(q["depth"]) < MIN_DEPTH:
        return {"status": "rejected", "reason": "missing, stale, or thin quote"}
    if not q.get("costs"):
        return dict(status="rejected", reason="no verified-cost input for this paper quote")
    costs = {k:D(v) for k,v in q["costs"].items()}
    rate = (costs["venue_bps"] + costs["asset_bps"]) / BPS
    slip = costs["slippage_bps"] / BPS
    network = costs["network"]
    price, depth = D(q["price"]), D(q["depth"])
    pos = b["positions"].get(asset)
    cash = D(b["cash"])
    if side == "buy":
        if pos is not None or stop is None or stop >= price:
            return {"status": "rejected", "reason": "existing position or invalid stop"}
        if any(not current(b["quotes"][a], at) for a in b["positions"]):
            return {"status": "rejected", "reason": "stale portfolio value"}
        execution = price * (1 + slip)
        budget = min(totals(b)[0] * BET, cash, depth * DEPTH)
        units = (max(D(0), budget - network) / (execution * (1 + rate))).quantize(ATOM, rounding=ROUND_DOWN)
        if not units:
            return {"status": "rejected", "reason": "no buying power"}
        gross = units * execution
        fee = network + gross * rate
        b["cash"] = str(cash - gross - fee)
        b["positions"][asset] = dict(units=str(units), cost=str(gross + fee), stop=str(stop))
    else:
        if not pos:
            return {"status": "rejected", "reason": "no position"}
        units, execution = D(pos["units"]), price * (1 - slip)
        gross = units * execution
        fee = network + gross * rate
        if gross > depth * DEPTH:
            return {"status": "rejected", "reason": "exit exceeds paper liquidity cap"}
        if gross < fee:
            return dict(status="rejected", reason="estimated fees exceed exit proceeds")
        proceeds = gross - fee
        b["cash"] = str(cash + proceeds)
        b["realized"] = str(D(b["realized"]) + proceeds - D(pos["cost"]))
        del b["positions"][asset]
    b["fees"] = str(D(b["fees"]) + fee)
    breakdown = dict(network=network, venue=gross*costs["venue_bps"]/BPS,
                     asset=gross*costs["asset_bps"]/BPS,
                     slippage=abs(execution-price)*units)
    accrued = b.setdefault("trade_costs", {})
    for k,v in breakdown.items():
        accrued[k] = str(D(accrued.get(k,"0")) + v)
    return dict(status="paper_fill", side=side, asset=asset, units=str(units),
                price=str(execution), fee=str(fee), venue=q["venue"],
                costs={k:str(v) for k,v in breakdown.items()})


def cited(e, at):
    if not isinstance(e.get("thesis"), str) or not 1 <= len(e["thesis"].strip()) <= 4000:
        raise ValueError("thesis required")
    if not isinstance(e.get("invalidation"), str) or not 1 <= len(e["invalidation"].strip()) <= 2000:
        raise ValueError("invalidation required")
    sources = e.get("sources")
    if not isinstance(sources, list) or not 1 <= len(sources) <= 10:
        raise ValueError("one to ten timestamped sources required")
    for src in sources:
        url = src.get("url", "")
        u = urlsplit(url)
        if len(url) > 1400 or u.scheme != "https" or not u.hostname or u.username or u.password:
            raise ValueError("HTTPS evidence URL required")
        if instant(src["seen"]) > at:
            raise ValueError("source arrived after the decision")


def mark_risk(b, at):
    nav, shares = totals(b)
    if not shares or any(not current(b["quotes"][a], at) for a in b["positions"]):
        return
    unit = nav / shares
    peak = max(unit, D(b["high"]))
    b["high"] = str(peak)
    if unit <= peak * (1 - DRAWDOWN):
        b["paused"] = True


def change(b, e, at, master):
    kind = e["kind"]
    if kind in ("seed", "redeem"):
        actor, amount = key(e["account"]), number(e["amount"])
        if any(not current(b["quotes"][a], at) for a in b["positions"]):
            raise ValueError("fresh portfolio marks required")
        nav, issued = totals(b)
        if issued and not nav:
            raise ValueError("pool has no positive NAV")
        unit = nav / issued if issued else D(1)
        owned, cash = D(b["shares"].get(actor, "0")), D(b["cash"])
        if kind == "redeem":
            payout = amount * unit                       # amount is shares
            if amount > owned or payout > cash or (amount == issued and b["positions"]):
                raise ValueError("insufficient shares or cash; no forced liquidation")
            new = owned - amount
            if new:
                b["shares"][actor] = str(new)
            else:
                b["shares"].pop(actor, None)
            b["cash"] = str(cash - payout)
            b["withdrawals"] = str(D(b["withdrawals"]) + payout)
            if amount == issued:
                b["high"] = "0"                          # drawdown latch requires operator review
            return dict(status="paper_redeem", shares=str(amount), amount=str(payout))
        minted = (amount / unit).quantize(ATOM, rounding=ROUND_DOWN)
        if not minted:
            raise ValueError("contribution below share precision")
        b["shares"][actor] = str(owned + minted)
        b["cash"] = str(cash + amount)
        b["deposits"] = str(D(b["deposits"]) + amount)
        return dict(status="paper_seed", shares=str(minted), amount=str(amount))
    if kind == "pause":
        b["paused"] = True
        return dict(status="paused")
    if kind == "quote":
        asset, p, depth = key(e["asset"]), number(e["price"]), number(e["depth"])
        if asset not in b["quotes"] and len(b["quotes"]) >= 50:
            raise ValueError("max 50 marked assets per book")
        costs = quoted_costs(e)
        venue = key(e["venue"]) if costs is not None else None
        b["quotes"][asset] = dict(price=str(p), depth=str(depth), at=at, costs=costs, venue=venue)
        mark_risk(b, at)
        pos = b["positions"].get(asset)
        if pos and (pos.get("stop_pending") or p <= D(pos["stop"])):
            pos["stop_pending"] = True
            return {"trigger": "stop", **fill(b, asset, "sell", at)}
        return dict(status="quote_recorded")
    if kind != "thesis":
        raise ValueError("unknown event kind")
    cited(e, at)
    side = e.get("action")
    if side == "hold":
        return dict(status="hold")
    if side not in ("buy", "sell"):
        raise ValueError("expected buy, sell or hold")
    asset = key(e["asset"])
    mark_risk(b, at)
    if side == "buy" and (b["paused"] or master):
        return dict(status="rejected", reason="new risk halted")
    return fill(b, asset, side, at, number(e["stop"]) if side == "buy" else None)


def open_desk(path):
    db = sqlite3.connect(path, isolation_level=None, timeout=10)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS books(chain TEXT PRIMARY KEY, state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS journal(
          seq INTEGER PRIMARY KEY, chain TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL,
          event TEXT NOT NULL, result TEXT NOT NULL, UNIQUE(chain,id));
        CREATE INDEX IF NOT EXISTS journal_window ON journal(at,chain);
    """)
    return db


def apply(db, event, lane):
    if not isinstance(event, dict):
        raise ValueError("expected object")
    chain, eid, kind = event["chain"], key(event["id"]), event["kind"]
    at = instant(event["at"])
    now = int(datetime.now(timezone.utc).timestamp())
    if at > now:
        raise ValueError("future event refused")
    payload = json.dumps(event, sort_keys=True, separators=(",", ":"), allow_nan=False)
    if len(payload.encode()) > 16000:
        raise ValueError("event exceeds journal size limit")
    # Separate ingestion pipes: neither source evidence nor a model proposal can seed or pause.
    if kind not in {"quotes": {"quote"}, "theses": {"thesis"},
                    "operator": {"seed", "redeem", "pause"}}[lane]:
        raise ValueError("event is not permitted on this input lane")
    if chain not in CHAINS and not (chain == "*" and kind == "pause"):
        raise ValueError("unknown chain")
    db.execute("BEGIN IMMEDIATE")
    try:
        old = db.execute("SELECT event,result FROM journal WHERE chain=? AND id=?", (chain,eid)).fetchone()
        if old:
            if old[0] != payload:
                raise ValueError("event ID reused with different content")
            db.commit()
            return {**json.loads(old[1]), "duplicate": True}
        row = db.execute("SELECT state FROM books WHERE chain=?", (chain,)).fetchone()
        b = json.loads(row[0]) if row else new_book()
        try:
            if at < b["asof"]:
                raise ValueError("event is older than accepted book time")
            master = db.execute("SELECT 1 FROM books WHERE chain='*'").fetchone() is not None
            result = change(b, event, at, master)
            mark_risk(b, at)
            b["asof"] = at
            result["paused"] = b["paused"] or master
            db.execute("INSERT OR REPLACE INTO books VALUES (?,?)", (chain,json.dumps(b)))
        except (ValueError, KeyError, AttributeError, TypeError, DecimalException) as err:
            result = dict(status="rejected", reason=str(err))
        db.execute("INSERT INTO journal(chain,id,at,event,result) VALUES (?,?,?,?,?)",
                   (chain,eid,at,payload,json.dumps(result)))
        db.commit()
        return result
    except BaseException:
        db.rollback()
        raise


def report(db, since=0, until=None):
    until = until if until is not None else int(datetime.now(timezone.utc).timestamp())
    out = {}
    master = db.execute("SELECT 1 FROM books WHERE chain='*'").fetchone() is not None
    for chain, state in db.execute("SELECT chain,state FROM books WHERE chain!='*' ORDER BY chain"):
        b = json.loads(state)
        nav, shares = totals(b)
        rows = db.execute("SELECT result FROM journal WHERE chain=? AND at>=? AND at<=?", (chain,since,until))
        counts = Counter(json.loads(row[0])["status"] for row in rows)
        marks_fresh = all(current(b["quotes"][a], until) for a in b["positions"])
        out[chain] = dict(currency=CHAINS[chain], cash=b["cash"], marked_nav=str(nav),
                          marks_fresh=marks_fresh, shares=str(shares), book_asof=b["asof"],
                          unit_nav=str(nav / shares) if shares else None,
                          pnl_since_start=str(nav - D(b["deposits"]) + D(b["withdrawals"])),
                          realized=b["realized"], fees=b["fees"], trade_costs=b.get("trade_costs", {}), paused=b["paused"] or master,
                          positions=len(b["positions"]), decisions=dict(counts))
    return {"paper_only": True, "master_stop": master, "books": out}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db", required=True)
    p.add_argument("command", choices=["quotes", "theses", "operator", "report"])
    p.add_argument("--since", help="UTC lower bound for report decision counts")
    args = p.parse_args()
    db = open_desk(args.db)
    try:
        if args.command == "report":
            print(json.dumps(report(db, instant(args.since) if args.since else 0), indent=2))
            return
        for line in iter(lambda: sys.stdin.readline(16002), ""):
            if len(line) > 16001 or (len(line) == 16001 and not line.endswith("\n")):
                raise SystemExit("Input line too long; stopping ingestion")
            try:
                result = apply(db, json.loads(line), args.command)
            except (ValueError, KeyError, TypeError) as err:
                result = dict(status="invalid_input", reason=str(err))
            print(json.dumps(result), flush=True)
    finally:
        db.close()


if __name__ == "__main__":
    main()
