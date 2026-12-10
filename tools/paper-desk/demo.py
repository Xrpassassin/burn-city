"""Run a synthetic five-chain scenario through separate CLI input lanes."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from desk import CHAINS

with tempfile.TemporaryDirectory() as directory:
    cli = [sys.executable, str(Path(__file__).with_name("desk.py")), "--db", str(Path(directory)/"paper.sqlite")]
    t0 = datetime.now(timezone.utc) - timedelta(minutes=1)

    def event(chain, eid, seconds, kind, **fields):
        at = (t0 + timedelta(seconds=seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")
        return dict(chain=chain, id=eid, at=at, kind=kind, **fields)

    def run(lane, rows):
        data = "".join(json.dumps(e)+"\n" for e in rows)
        result = subprocess.run([*cli,lane],input=data,capture_output=True,text=True,check=True)
        return [json.loads(r) for r in result.stdout.splitlines()]

    # Illustrative synthetic values, not network or venue rates.
    network = dict(xrpl="0.001", solana="0.0001", sui="0.01", ethereum="0.002", base="0.0004")
    def costs(chain):
        return dict(venue="synthetic",costs=dict(network=network[chain], venue_bps="30",
                                                asset_bps="0", slippage_bps="50"))

    assert all(r["status"] == "paper_seed" for r in run("operator", [
        event(c,"seed",0,"seed",account="example",amount="100") for c in CHAINS]))
    run("quotes",[event(c,"open",1,"quote",asset="mock:asset",price="1",depth="10000",**costs(c)) for c in CHAINS])
    seen = event("xrpl","open",1,"quote")["at"]
    assert all(r["status"] == "paper_fill" for r in run("theses",[
        event(c,"idea",2,"thesis",action="buy",asset="mock:asset",stop="0.90",
              thesis="Synthetic support test; not a real trade.", invalidation="Mark falls through 0.90.",
              sources=[dict(url="https://example.invalid/synthetic",seen=seen)]) for c in CHAINS]))
    run("quotes",[event(c,"next",3,"quote",asset="mock:asset",
                        price="0.80" if c=="solana" else "1.10",depth="10000",**costs(c)) for c in CHAINS])
    out = subprocess.check_output([*cli,"report"],text=True)
    result = json.loads(out)
    assert result["paper_only"] and len(result["books"]) == len(CHAINS)
    assert result["books"]["solana"]["positions"] == 0
    assert result["books"]["xrpl"]["positions"] == 1
    print(out)
