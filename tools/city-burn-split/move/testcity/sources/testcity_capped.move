/// Control case: the classic model. The publisher keeps the TreasuryCap (registry supply
/// state stays Unknown), so only the cap owner can burn with coin::burn.
module testcity::testcity_capped;

use sui::coin_registry;

public struct TESTCITY_CAPPED has drop {}

fun init(otw: TESTCITY_CAPPED, ctx: &mut TxContext) {
    let (init, mut cap) = coin_registry::new_currency_with_otw(
        otw, 6, b"TESTCITYC".to_string(), b"Test City Token (capped control)".to_string(),
        b"Neutral control token: TreasuryCap kept by publisher".to_string(), b"".to_string(), ctx,
    );
    let minted = cap.mint(1_000_000_000, ctx);
    transfer::public_transfer(minted, ctx.sender());
    let meta = init.finalize(ctx);
    transfer::public_transfer(meta, ctx.sender());
    transfer::public_transfer(cap, ctx.sender());
}
