/// Neutral test coin for the 50/50 burn/LP rehearsal. Not a real asset.
/// Supply model: the whole test supply is minted once at publish, then the
/// TreasuryCap is locked into the shared Currency as BurnOnly, so any holder
/// can burn (coin_registry::burn) and total supply drops, but nobody can mint.
module testcity::testcity;

use sui::coin_registry;

public struct TESTCITY has drop {}

const SUPPLY: u64 = 1_000_000_000_000; // 1,000,000 TESTCITY at 6 decimals

fun init(otw: TESTCITY, ctx: &mut TxContext) {
    let (mut init, mut cap) = coin_registry::new_currency_with_otw(
        otw, 6, b"TESTCITY".to_string(), b"Test City Token".to_string(),
        b"Neutral test token for burn/LP rehearsal".to_string(), b"".to_string(), ctx,
    );
    let minted = cap.mint(SUPPLY, ctx);
    transfer::public_transfer(minted, ctx.sender());
    init.make_supply_burn_only_init(cap);
    let meta = init.finalize(ctx);
    transfer::public_transfer(meta, ctx.sender());
}
