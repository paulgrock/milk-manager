# Soap oils: SAP values matched to Bramble Berry

The farm's oils, ready to enter into the Soap oil list once it's built (see `docs/adr/0002-soap-lye-is-checked-not-calculated.md`).
Taken from Bramble Berry's lye calculator (https://www.brambleberry.com/lyecalculator) on 2026-12-09: solid soap, grams,
no superfat, 1000 g of the one oil. SAP value = lye ÷ 1000 × 0.97, since Bramble Berry assumes 97%-pure lye.

| Oil | Bramble Berry product | Lye for 1000 g | SAP value (NaOH) |
| --- | --- | --- | --- |
| Pomace olive oil | Olive Oil - Pomace | 134 g | 0.1300 |
| Coconut oil | Coconut Oil | 178 g | 0.1727 |
| Virgin coconut oil | Virgin Coconut Oil | 195 g | 0.1892 |
| Castor oil | Castor Oil | 135 g | 0.1310 |
| Babassu oil | Babassu Oil | 175 g | 0.1698 |
| Shea butter | Shea Butter (Raw Shea Butter is the same) | 133 g | 0.1290 |
| Cocoa butter | Cocoa Butter Pastilles (both wafers are the same) | 137 g | 0.1329 |
| Coffee oil | Coffee Seed Oil (Coffee Butter is 133 g) | 139 g | 0.1348 |
| Beeswax | Yellow Beeswax | 70 g | 0.0679 |
| Mango butter | Mango Butter | 137 g | 0.1329 |
| Egg | Not in Bramble Berry's list: an additive, no SAP value | — | — |

The farm uses both coconut oils, and they're kept as separate oils: virgin takes about 10% more lye than regular,
so a recipe has to name the one actually used.

## How Bramble Berry works it out

Checked against two mixes: lye = each oil's grams × (lye for 1000 g ÷ 1000), added up, × (1 − superfat).
- Coconut oil 1000 g at 5% superfat: 178 × 0.95 = 169.1 g. Bramble Berry: 169.1 g.
- Olive 600 g + coconut 400 g at 5%: (80.4 + 71.2) × 0.95 = 144.02 g. Bramble Berry: 144.02 g.

The app's lye check (oils × SAP × (1 − superfat) ÷ 0.97) gives exactly the same numbers, because the 0.97 cancels.

Bramble Berry's liquid is always 2.236 × the lye, about a 31% lye solution. The app doesn't check liquid.
