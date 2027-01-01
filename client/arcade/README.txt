EMBER CATCHER
Original silent BURN City cartridge, built by scripts/arcade/build-ember.py.
All graphics, 6502 program and game rules are authored here; no commercial ROMs,
BIOS, music, external assets, awards, real tokens, or network gameplay.
Rebuild: python scripts/arcade/build-ember.py
Core verification: node client/js/arcade-cabinet-core.test.mjs
Optional native local client verification: node scripts/arcade/cabinet-native.cjs http://127.0.0.1:PORT /tmp/arcade-proof
Uses pinned unmodified JSNES 3.1.0 (Apache License 2.0), bundled under client/vendor/jsnes-3.1.0.
The cabinet session is intentionally local; idle props do not execute the emulator.
