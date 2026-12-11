# Soap lye is worked out, and can be overridden

Supersedes [0002](0002-soap-lye-is-checked-not-calculated.md).

The recipe editor now works out a soap recipe's lye and goat milk. The soaper gives the oils' total weight and each ingredient's share; the app works out the lye from the oils' SAP values, the superfat and the lye purity, the same math the lye check already used, and the goat milk from the lye at the recipe's lye concentration. The farm asked for the calculator in the recipe editor.

The soaper can still type their own lye instead. A typed lye is checked against the worked-out amount as before, warning when they're more than 1% apart, and never blocking the save.

The safety worry in 0002, that the app would become the only source of a number that burns skin when it's wrong, is handled by keeping the app matched to Bramble Berry rather than by not calculating:

- Each oil's SAP value is still matched to Bramble Berry (docs/soap-oils.md), and lye purity still starts at 97%, so the worked-out lye agrees with Bramble Berry to within rounding. The unit tests pin two of Bramble Berry's own results.
- Only owners can change a SAP value.
- An oil with no SAP value means the lye can't be worked out; the editor says so and asks for the soaper's own amount.

## Lye concentration

Bramble Berry doesn't ask for the liquid. Tested on 2026-12-11 at 5% superfat, 16 oz of coconut oil gives 2.71 oz of lye and 6.05 oz of liquid, and 16 oz of pomace olive oil gives 2.04 oz and 4.55 oz: the liquid follows the lye, at about 31% lye concentration (lye ÷ lye and liquid). Recipes start at 31%, and each can change it. The farm's liquid is always goat milk.

## Considered options

- **Keep checking only (0002).** Safe, but the farm still has to use a second calculator for every recipe.
- **Work it out with no override.** Simpler, but there'd be no way to follow a recipe from elsewhere exactly, or to get past an oil with no SAP value.
- **Liquid as a percent of the oils.** SoapCalc's old default, but it isn't how Bramble Berry works, so the two would disagree.
