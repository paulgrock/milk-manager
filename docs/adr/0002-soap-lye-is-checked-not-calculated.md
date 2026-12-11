# Soap lye is checked, not calculated

Superseded by [0003](0003-soap-lye-is-worked-out-and-can-be-overridden.md).

The soaper types a soap recipe's lye amount themselves, worked out with the calculator they already trust: Bramble Berry's. The app checks that amount against its own figure, using sodium hydroxide only: oil weights × SAP values × (1 − superfat) ÷ lye purity. It warns when the two differ by more than 1%, and it never blocks saving. Too much lye burns skin, so the app shouldn't become the only source for that number. A check still catches typos and scaling mistakes, which is most of the benefit of a calculator for nearly the same work.

The farm enters the oils it actually uses, about ten, rather than starting from a large published list. Each oil's SAP value is matched to Bramble Berry: enter 1000 g of only that oil at 0% superfat, then multiply the lye it gives by 0.97 and divide by 1000. Lye purity starts at 97%, which is what Bramble Berry assumes. With both matched, the app agrees with Bramble Berry to within rounding, so a 1% tolerance only flags real mistakes.

## Considered options

- **Store recipes as written, with no lye math.** The simplest option, but a mistyped lye amount or a badly scaled batch would go unnoticed.
- **A full lye calculator.** Enter oils and superfat, and the app gives the lye and liquid. The math is short, but the app would become the only source of a safety-critical number.
- **Seed oils from soap-calc's MIT-licensed `oils.json` (about 150 oils).** Too many values to check by hand, from a small project. It also ignores lye purity, so every recipe from Bramble Berry, which assumes 97%-pure lye, would come out about 3% off.
- **Import recipes from SoapCalc.net's JSON export.** Bramble Berry, the calculator the farm uses, has no export. SoapCalc's terms also forbid copying its oil data, so only recipe files could come across.

## Consequences

- The check is only as good as the farm's oil list. Only owners can change a SAP value, and each oil notes where its value came from.
- An oil with no SAP value can't be checked. The recipe shows its check as incomplete rather than passing.
- If the farm switches lye supplier or calculator, the lye purity setting has to change with it, and possibly the SAP values too.
- Switching to a full calculator later is a small step, because the expected amount is already worked out.
