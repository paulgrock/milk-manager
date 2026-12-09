# Soap lye is checked, not calculated

The soaper types a soap recipe's lye amount themselves, worked out with a tool they already trust such as SoapCalc.net. The app checks that amount against its own figure: oil weights × SAP values × (1 − superfat), using sodium hydroxide only. It warns when the two differ by more than about 2% and never blocks saving. Too much lye burns skin, so the app shouldn't become the only source for that number. A check still catches typos and scaling mistakes, which is most of the benefit of a calculator for nearly the same work.

## Considered options

- **Store recipes as written, with no lye math.** The simplest option, but a mistyped lye amount or a badly scaled batch would go unnoticed.
- **A full lye calculator.** Enter oils and superfat, and the app gives the lye and liquid. The math is short. The risk is in the oil list's SAP values, which here are seeded from soap-calc's MIT-licensed `oils.json`, a small project, and spot-checked. If one value were wrong, every recipe using that oil would come out lye-heavy, with nothing to compare against.

## Consequences

- The oil list must be accurate for the warning to mean anything. Only owners can change a SAP value.
- An oil with no SAP value can't be checked. The recipe says the check is incomplete; it doesn't pass silently.
- Switching to a full calculator later is a small step: the expected amount is already worked out.
