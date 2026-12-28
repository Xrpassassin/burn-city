#!/usr/bin/env python3
"""Original silent NROM cartridge. Reproducible, no external assets or assembler."""
from pathlib import Path
import hashlib
import sys

p = bytearray()
labels = {}
refs = []
def b(*xs): p.extend(xs)
def lab(n): labels[n] = 0xc000 + len(p)
def addr(op,n):
    b(op); refs.append((len(p),n,False)); b(0,0)
def branch(op,n):
    b(op); refs.append((len(p),n,True)); b(0)
def lda(v): b(0xa9,v)
def sta(a): b(0x8d,a&255,a>>8)
def zp(a): b(0x85,a)
def ld(a): b(0xa5,a)
def ppu(a):
    lda(a>>8);sta(0x2006);lda(a&255);sta(0x2006)
def wait(n):
    lab(n);b(0x2c,2,0x20);branch(0x10,n)
def setz(a,v): lda(v);zp(a)
lab('reset')
b(0x78,0xd8,0xa2,0xff,0x9a,0xe8)
# Disable rendering, NMI, APU, and frame IRQ.
b(0x8e,0,0x20,0x8e,1,0x20,0x8e,0x15,0x40)
lda(0x40);sta(0x4017)
b(0x2c,2,0x20)
wait('boot1');wait('boot2')
# Clear OAM shadow, fill all unused sprites with hidden Y.
b(0xa2,0);lda(0xff)
lab('clear_oam');b(0x9d,0,2,0xe8);branch(0xd0,'clear_oam')
# All RAM game state zero except initial locations: paddle x=$00, ember x/y=$01/$02,
# score units=$03 (decimal 0..9), controller=$04, spawn seed=$05, miss units=$06, score/miss tens=$07/$08.
setz(0,0x78);setz(1,0x78);setz(2,0x38);setz(3,0);setz(4,0);setz(5,0x53);setz(6,0);setz(7,0);setz(8,0)
# Palette; all CHR art is original.
ppu(0x3f00)
b(0xa2,0);lab('pal');addr(0xbd,'palette');sta(0x2007);b(0xe8,0xe0,32);branch(0xd0,'pal')
ppu(0x2000)
b(0xa0,4,0xa2,0);lda(0)
lab('clear_nt');sta(0x2007);b(0xe8);branch(0xd0,'clear_nt');b(0x88);branch(0xd0,'clear_nt')
font={
'0':['01110','10001','10011','10101','11001','10001','01110'],
'1':['00100','01100','00100','00100','00100','00100','01110'],
'2':['01110','10001','00001','00110','01000','10000','11111'],
'3':['11110','00001','00001','01110','00001','00001','11110'],
'4':['00010','00110','01010','10010','11111','00010','00010'],
'5':['11111','10000','10000','11110','00001','00001','11110'],
'6':['01110','10000','10000','11110','10001','10001','01110'],
'7':['11111','00001','00010','00100','01000','01000','01000'],
'8':['01110','10001','10001','01110','10001','10001','01110'],
'9':['01110','10001','10001','01111','00001','00001','01110'],
'A':['01110','10001','10001','11111','10001','10001','10001'],
'B':['11110','10001','10001','11110','10001','10001','11110'],
'C':['01111','10000','10000','10000','10000','10000','01111'],
'D':['11110','10001','10001','10001','10001','10001','11110'],
'E':['11111','10000','10000','11110','10000','10000','11111'],
'F':['11111','10000','10000','11110','10000','10000','10000'],
'G':['01111','10000','10000','10111','10001','10001','01111'],
'H':['10001','10001','10001','11111','10001','10001','10001'],
'I':['01110','00100','00100','00100','00100','00100','01110'],
'J':['00111','00010','00010','00010','10010','10010','01100'],
'K':['10001','10010','10100','11000','10100','10010','10001'],
'L':['10000','10000','10000','10000','10000','10000','11111'],
'M':['10001','11011','10101','10101','10001','10001','10001'],
'N':['10001','11001','10101','10011','10001','10001','10001'],
'O':['01110','10001','10001','10001','10001','10001','01110'],
'P':['11110','10001','10001','11110','10000','10000','10000'],
'Q':['01110','10001','10001','10001','10101','10010','01101'],
'R':['11110','10001','10001','11110','10100','10010','10001'],
'S':['01111','10000','10000','01110','00001','00001','11110'],
'T':['11111','00100','00100','00100','00100','00100','00100'],
'U':['10001','10001','10001','10001','10001','10001','01110'],
'V':['10001','10001','10001','10001','10001','01010','00100'],
'W':['10001','10001','10001','10101','10101','11011','10001'],
'X':['10001','10001','01010','00100','01010','10001','10001'],
'Y':['10001','10001','01010','00100','00100','00100','00100'],
'Z':['11111','00001','00010','00100','01000','10000','11111'],
}
glyph={s:i+1 for i,s in enumerate(font)}
def text_at(x,y,s):
    ppu(0x2000+y*32+x)
    for ch in s: lda(glyph.get(ch,0));sta(0x2007)
text_at(9,3,'EMBER CATCHER')
text_at(3,5,'CAUGHT 00')
text_at(19,5,'MISSED 00')
text_at(7,27,'MOVE LEFT RIGHT')
# Ground line (tile 39). Sprite CHR tiles 40/41.
ppu(0x2000+25*32+2);b(0xa2,28);lda(39)
lab('line');sta(0x2007);b(0xca);branch(0xd0,'line')
lda(0);sta(0x2000);sta(0x2005);sta(0x2005);lda(0x1e);sta(0x2001)
lab('frame')
wait('vblank')
# Read controller serial latch A,B,Select,Start,Up,Down,Left,Right.
lda(1);sta(0x4016);lda(0);sta(0x4016);zp(4);b(0xa2,8)
lab('read_pad');b(0xad,0x16,0x40,0x4a,0x26,4,0xca);branch(0xd0,'read_pad')
ld(4);b(0x29,2);branch(0xf0,'right');ld(0);b(0xc9,11);branch(0x90,'right');b(0x38,0xe9,3);zp(0)
lab('right');ld(4);b(0x29,1);branch(0xf0,'fall');ld(0);b(0xc9,0xdf);branch(0xb0,'fall');b(0x18,0x69,3);zp(0)
lab('fall');ld(2);b(0x18,0x69,2);zp(2);b(0xc9,184);branch(0xb0,'check_catch');addr(0x4c,'draw');lab('check_catch')
# Catch if ember x is from paddle x-6 to paddle x+23 (left bounds safe).
ld(1);b(0x18,0x69,6,0xc5,0);branch(0x90,'miss')
ld(0);b(0x18,0x69,23,0xc5,1);branch(0x90,'miss')
ld(3);b(0x18,0x69,1,0xc9,10);branch(0x90,'catch_store');lda(0);zp(3);ld(7);b(0x18,0x69,1,0xc9,10);branch(0x90,'catch_tens');lda(0);lab('catch_tens');zp(7);addr(0x4c,'respawn');lab('catch_store');zp(3);addr(0x4c,'respawn')
lab('miss');ld(6);b(0x18,0x69,1,0xc9,10);branch(0x90,'miss_store');lda(0);zp(6);ld(8);b(0x18,0x69,1,0xc9,10);branch(0x90,'miss_tens');lda(0);lab('miss_tens');zp(8);addr(0x4c,'respawn');lab('miss_store');zp(6)
lab('respawn');setz(2,56)
# Two alternating halves, range 16..207. Seed cycles across full 8-bit.
ld(5);b(0x18,0x69,73);zp(5);b(0x29,0xbf,0x18,0x69,16);zp(1)
lab('draw')
# Sprite 0 ember, sprites 1..3 paddle. Write shadow OAM then DMA.
ld(2);sta(0x0200);lda(40);sta(0x0201);lda(0);sta(0x0202);ld(1);sta(0x0203)
for i in range(3):
    a=0x0204+i*4
    lda(190);sta(a);lda(41);sta(a+1);lda(1);sta(a+2)
    ld(0);b(0x18,0x69,i*8);sta(a+3)
lda(0);sta(0x2003);lda(2);sta(0x4014)
ppu(0x2000+5*32+10);ld(7);b(0x18,0x69,1);sta(0x2007);ld(3);b(0x18,0x69,1);sta(0x2007)
ppu(0x2000+5*32+26);ld(8);b(0x18,0x69,1);sta(0x2007);ld(6);b(0x18,0x69,1);sta(0x2007)
lda(0);sta(0x2005);sta(0x2005);addr(0x4c,'frame')
lab('irq');b(0x40)
lab('palette');b(0x0f,0x30,0x27,0x16,0x0f,0x30,0x21,0x11,0x0f,0x30,0x26,0x16,0x0f,0x30,0x20,0x10,
0x0f,0x27,0x16,0x30,0x0f,0x2a,0x1a,0x30,0x0f,0x30,0x21,0x11,0x0f,0x30,0x16,0x27)
for pos,n,rel in refs:
    target=labels[n]
    if rel:
        off=target-(0xc000+pos+1)
        assert -128<=off<=127,(n,off)
        p[pos]=off&255
    else: p[pos:pos+2]=target.to_bytes(2,'little')
assert len(p)<0x3ffa
p.extend(bytes(0x3ffa-len(p)))
for n in ('irq','reset','irq'): p.extend(labels[n].to_bytes(2,'little'))
chrdata=bytearray(8192)
def tile(i,rows):
    for y,row in enumerate(rows):
        vals=[int(x) for x in row]
        chrdata[i*16+y]=sum((v&1)<<(7-x) for x,v in enumerate(vals))
        chrdata[i*16+y+8]=sum(((v>>1)&1)<<(7-x) for x,v in enumerate(vals))
for s,rows in font.items(): tile(glyph[s],['0'+r+'00' for r in rows]+['00000000'])
tile(39,['00000000']*3+['11111111']*2+['00000000']*3)
tile(40,['00010000','00012000','00122000','01233200','01233210','12233320','01233210','00111000'])
tile(41,['00000000','11111111','22222222','23333332','11111111','00000000','00000000','00000000'])
rom=b'NES\x1a'+bytes([1,1])+bytes(10)+p+chrdata
assert len(rom)==24592
target=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[2]/'client/arcade/ember-catcher.nes'
target.write_bytes(rom)
print(hashlib.sha256(rom).hexdigest(), len(rom), target)
