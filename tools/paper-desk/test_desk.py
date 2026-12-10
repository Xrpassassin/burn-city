import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from decimal import Decimal
from desk import apply, open_desk, report


class Desk(unittest.TestCase):
    def setUp(self):
        self.db = open_desk(":memory:")
        self.base = datetime.now(timezone.utc) - timedelta(minutes=15)
        self.seq = 0

    def tearDown(self):
        self.db.close()

    def time(self, seconds):
        return (self.base + timedelta(seconds=seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")

    def send(self, kind, seconds=0, chain="solana", **extra):
        self.seq += 1
        event = dict(id=str(self.seq), at=self.time(seconds), kind=kind, chain=chain, **extra)
        lane = {"thesis": "theses", "quote": "quotes"}.get(kind, "operator")
        return apply(self.db, event, lane)

    def seed(self, seconds=0, chain="solana", amount="100"):
        return self.send("seed", seconds, chain, account="pilot", amount=amount)

    def quote(self, seconds, price="1", depth="10000", chain="solana", network="0.001"):
        return self.send("quote", seconds, chain, asset="mock:asset", price=price, depth=depth,
                         venue="synthetic", costs=dict(network=network, venue_bps="30",
                                                       asset_bps="0", slippage_bps="50"))

    def idea(self, seconds, action="buy", chain="solana", seen=0):
        return self.send("thesis", seconds, chain, asset="mock:asset", action=action, stop="0.9",
                         thesis="A thesis, not an instruction.", invalidation="Support fails.",
                         sources=[{"url":"https://example.invalid/synthetic", "seen":self.time(seen)}])

    def state(self, chain="solana"):
        return json.loads(self.db.execute("SELECT state FROM books WHERE chain=?", (chain,)).fetchone()[0])

    def test_chain_isolation_even_when_currency_is_shared(self):
        for chain in ("ethereum","base"):
            self.seed(chain=chain)
            self.quote(1, chain=chain)
        self.assertEqual(self.idea(2,chain="ethereum")["status"],"paper_fill")
        self.assertEqual(self.state("base")["cash"],"100")
        self.assertEqual(self.state("base")["positions"],{})

    def test_costs_fail_closed_and_are_distinct_across_evm_chains(self):
        for chain, cost in (("ethereum","0.1"), ("base","0.001")):
            self.seed(chain=chain)
            self.quote(1,chain=chain,network=cost)
        eth = self.idea(2,chain="ethereum")
        base = self.idea(2,chain="base")
        self.assertEqual(eth["costs"]["network"],"0.1")
        self.assertEqual(base["costs"]["network"],"0.001")
        self.assertLess(Decimal(eth["units"]),Decimal(base["units"]))
        self.assertEqual(Decimal(eth["fee"]),Decimal(eth["costs"]["venue"]) + Decimal("0.1"))
        self.seed()
        self.send("quote",1,asset="mock:asset",price="1",depth="10000")
        self.assertIn("cost", self.idea(2)["reason"])
        self.assertEqual(self.state()["cash"],"100")
        self.quote(3,network="20")
        self.assertEqual(self.idea(4)["status"],"rejected")

    def test_fees_slippage_and_stop_retry(self):
        self.seed()
        self.quote(1)
        trade = self.idea(2)
        self.assertEqual(trade["price"],"1.005")
        self.assertGreater(Decimal(trade["fee"]),0)
        self.assertEqual(self.quote(3,"0.8","50")["reason"],"exit exceeds paper liquidity cap")
        self.assertEqual(self.quote(4,"0.95")["trigger"],"stop")  # latch survives recovery
        self.assertEqual(self.state()["positions"],{})
        self.assertLess(Decimal(self.state()["realized"]),0)

    def test_drawdown_pauses_only_that_chain(self):
        self.seed()
        self.seed(chain="sui")
        self.quote(1)
        self.assertEqual(self.idea(2)["status"],"paper_fill")
        self.quote(3,"0.1","10")
        self.assertTrue(self.state()["paused"])
        self.assertFalse(self.state("sui")["paused"])
        self.assertEqual(self.idea(4)["reason"],"new risk halted")

    def test_master_stop_does_not_claim_to_liquidate(self):
        self.seed()
        self.quote(1)
        self.idea(2)
        self.send("pause",3,"*")
        self.assertTrue(report(self.db)["master_stop"])
        self.assertTrue(self.state()["positions"])
        self.assertEqual(self.idea(4)["reason"],"new risk halted")
        self.assertEqual(self.idea(5,"sell")["status"],"paper_fill")

    def test_invalid_source_stale_quotes_and_holds_are_journaled(self):
        self.seed()
        self.quote(1)
        self.assertEqual(self.idea(2,seen=3)["reason"],"source arrived after the decision")
        self.assertEqual(self.idea(250)["status"],"rejected")
        self.assertEqual(self.idea(251,"hold")["status"],"hold")
        self.assertEqual(self.quote(100)["status"],"rejected")
        self.assertEqual(report(self.db)["books"]["solana"]["decisions"]["rejected"],3)

    def test_shares_priced_at_current_nav_and_pnl_excludes_contributions(self):
        self.seed()
        self.quote(1)
        self.idea(2)
        self.quote(3,"2")
        before = report(self.db, until=self.base_ts(3))["books"]["solana"]
        add = self.send("seed",4,account="other",amount="10")
        after = report(self.db, until=self.base_ts(4))["books"]["solana"]
        self.assertLess(Decimal(add["shares"]),10)
        self.assertEqual(before["pnl_since_start"],after["pnl_since_start"])
        self.assertLess(abs(Decimal(before["unit_nav"])-Decimal(after["unit_nav"])),Decimal("0.000000000001"))
        self.assertEqual(self.send("redeem",5,account="other",amount="1")["status"],"paper_redeem")
        self.assertEqual(self.send("redeem",6,account="other",amount="999")["status"],"rejected")

    def base_ts(self, seconds):
        return int((self.base + timedelta(seconds=seconds)).timestamp())

    def test_replay_is_idempotent_on_restart_and_input_lanes_stay_separate(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"desk.sqlite"
            evt = dict(chain="xrpl",id="unique",kind="seed",at=self.time(1),account="pilot",amount="4")
            db = open_desk(path)
            with self.assertRaises(ValueError):
                apply(db,evt,"theses")
            apply(db,evt,"operator")
            db.close()
            db = open_desk(path)
            try:
                self.assertTrue(apply(db,evt,"operator")["duplicate"])
                with self.assertRaises(ValueError):
                    apply(db,{**evt,"amount":"40"},"operator")
                self.assertEqual(report(db)["books"]["xrpl"]["cash"],"4")
            finally:
                db.close()


if __name__ == "__main__":
    unittest.main()
