# Milk Manager

Records for a dairy goat herd: the goats, their milk, breeding and care, and what the farm makes from the milk.

## Language

### Cheese

**Make**:
One session of making a single cheese type, or a single soap recipe, on one day. Cheese and soap each have their own makes.
_Avoid_: Batch, wheel, lot

**Cheese type**:
A kind of cheese the farm makes, such as chèvre or tomme, with its usual aging time. The farm keeps its own list and adds to it.
_Avoid_: Cheese kind, recipe, style

**Aging time**:
How long a cheese type usually ages before it's ready, in days; zero for fresh cheese.
_Avoid_: Cure time, ripening period

**Ready date**:
The day a make is expected to be ready to use or sell: the make date plus its cheese type's aging time or its soap recipe's cure time, unless changed for that make.
_Avoid_: Done date, due date

**Fresh**:
A make that's ready the day it's made (its ready date is its make date), such as chèvre. It has no wait, so it's never listed as coming ready.
_Avoid_: Unaged

**Finished**:
A make that has all been used, sold or given away.
_Avoid_: Closed, archived, used up

### Soap

**Soap recipe**:
A soap the farm makes, such as lavender oatmeal: its ingredients and amounts, its steps, and its usual cure time. It's to soap what a cheese type is to cheese. The farm keeps its own list and adds to it.
_Avoid_: Soap type, formula, scent

**Ingredients as made**:
The ingredients and amounts a soap make actually used. They're copied from its recipe when the make is recorded, scaled to its batch size, and can be changed for that make. Changing the recipe later leaves them as they were.
_Avoid_: Make recipe, snapshot

**Batch size**:
The total weight of oils and fats in a soap make. A recipe has a usual batch size; a make can be bigger or smaller, and its other amounts scale with it.
_Avoid_: Batch weight, yield

**Oil**:
An oil or fat that soap is made from, such as olive oil or lard, with its SAP value. The farm keeps one list of the oils it actually uses, added by hand, and all its recipes use it. Fragrances, colorants and additives are ingredients too, but they aren't oils and take no lye.
_Avoid_: Base oil, fat (on its own)

**Share**:
How much of a recipe an ingredient is, written as any number against the other ingredients: olive 6, coconut 3 and castor 1 make the oils 60%, 30% and 10%. Ingredients that aren't oils use the same scale, measured against the oils, so 0.3 beside them is 3% of the oils. The recipe's batch size turns shares into ounces.
_Avoid_: Ratio, parts (in the app's words)

**Max of a batch**:
The most of a recipe's oils one oil should be, as a percent, such as 15% for coconut oil. A recipe over it gets a warning, never a block.
_Avoid_: Usage rate, limit (on its own)

**Bars**:
How many bars a soap make is cut into. A make starts with an estimate from its recipe's usual bars per batch, scaled to its batch size, which is replaced once the bars are cut.
_Avoid_: Pieces, units, yield

**Price per bar**:
What one bar of a soap recipe sells for. A new make starts at its recipe's price, which can be changed for that make.
_Avoid_: Bar price, unit price

**Cure time**:
How long a soap recipe usually cures after it's made before it's ready, in days.
_Avoid_: Aging time, drying time

**Milk used**:
How much of the herd's milk a soap make used in place of water, by weight. Left blank for soap made without milk.
_Avoid_: Liquid, milk gallons

**SAP value**:
How much pure lye (sodium hydroxide) it takes to turn a given weight of one oil into soap. The farm's soap uses sodium hydroxide only. Each oil's value is matched to the farm's own lye calculator, Bramble Berry's, so the two agree. A recipe's oils and their SAP values give the lye it should need.
_Avoid_: Saponification number, lye factor

**Superfat**:
How much less lye a soap recipe uses than its oils would take, as a percent (usually around 5%), so some oil is left in the bar unsaponified. The lye check allows for it.
_Avoid_: Lye discount, excess fat

**Lye purity**:
How much of the farm's lye is actually sodium hydroxide, as a percent: 97% to start, which is what Bramble Berry's calculator assumes. Less pure lye means weighing out more of it.
_Avoid_: Lye strength, lye concentration

**Lye concentration**:
How much of the lye and milk together is lye, by weight, as a percent: lye ÷ (lye + milk). It sets how much goat milk a recipe uses. Recipes start at 31%, which Bramble Berry's calculator always uses.
_Avoid_: Water ratio, water as percent of oils

**Worked-out lye**:
The lye a recipe's oils need: their SAP values and weights, less the superfat, divided by the lye purity. The recipe editor fills it in, and the goat milk follows it at the lye concentration.
_Avoid_: Lye calc

**Lye check**:
Comparing a lye amount the soaper typed themselves with the worked-out lye, and flagging it when the two are more than 1% apart. The typed amount is still the one used.
_Avoid_: Lye calculator

### Chores

**Chore**:
A farm task that repeats every so many days and belongs to the farm rather than to a goat, such as cleaning stalls or filling waterers.
_Avoid_: Task, job, to-do

**Chore done**:
One time a chore was done: the date, who did it, and an optional note. A chore is next due its repeat time after the last one.
_Avoid_: Completion, check-off

**Not recorded yet**:
A chore with no chore done on record, so it has no due date. It stays off Today and the calendar until a date is entered.
_Avoid_: Never done, overdue

### Reminders

**Due soon**:
Coming due within a quarter of its repeat time, and never more than 7 days ahead. Applies to care and chores alike.
_Avoid_: Upcoming, almost due

### Milk

**Milking order**:
The order does come onto the milking stand. Milk entry lists them that way, so typing follows the barn.
_Avoid_: Sort order, line order

### Adoptions

**Adopter**:
A person who reserves or adopts a kid or goat from the farm. The farm keeps them from year to year.
_Avoid_: Buyer, customer, client

**Kidding season**:
The year a doe's kids are born. A reservation is for one season.
_Avoid_: Year, kidding year

**Reservation**:
An adopter's place in line for kids in a kidding season: from one doe or any doe, of the sex they want, and how many.
_Avoid_: Waitlist entry, hold, booking

**Place in line**:
Where a reservation stands among others for the same doe's kids that season. First in line gets first pick.
_Avoid_: Priority, rank, queue position

**Deposit**:
Money an adopter pays to hold a reservation. It comes off the adoption fee when they adopt; otherwise it's refunded, kept, or moved to another doe or season.
_Avoid_: Down payment, hold fee

**Match**:
Pairing a kid that's been born with a reservation, before it's adopted.
_Avoid_: Assign, allocate

**Adoption**:
One kid or goat going to an adopter for an adoption fee, with an optional pickup date. The goat leaves the herd on pickup. The books still count it as a kid or goat sale.
_Avoid_: Sale, purchase, order

**Adoption fee**:
What an adopter pays for a kid or goat, before any deposit comes off.
_Avoid_: Price, sale price

### Finances

**Money Manager export**:
A file from the household's Money Manager app holding every settled bank Transaction in its Farm Categories since a start date. Each export is complete, not a list of changes.
_Avoid_: Bank feed, statement, download

**Imported entry**:
An income or expense that came from a Money Manager export. Its date, amount and payee are changed in Money Manager. Its category, goat and notes are changed here.
_Avoid_: Bank entry, synced entry

**Milk cost per gallon**:
What it costs the farm to produce a gallon of milk: expenses divided by all the milk recorded, sold or not, at 8.6 lb a gallon. It's shown for feed alone (with minerals) and for all running costs.
_Avoid_: Milk price, break-even price

**Running costs**:
Every expense except equipment and cheese and soap supplies. They cover the whole herd, including bucks, kids and dry does.
_Avoid_: Overhead, operating costs

**Cheese and soap supplies**:
What's bought to make cheese and soap, such as cultures, oils, lye and molds. Kept apart so it isn't counted as a cost of the milk.
_Avoid_: Ingredients, making supplies

### Milk tests

**Test sheet**:
What gets written by hand on the lab's two DHIR forms for one test day (the Owner's Options form and the barn sheet), shown in the app in the forms' order so it can be copied across. Opened from Milk tests for any milking day, whether or not the test has been recorded yet. Only the handwritten parts: the lab prints everything else.
_Avoid_: Test form, printout, report

**Barn sheet**:
The lab's form with one row per doe, printed with her last test's results. On test day the owner writes each doe's 1st (AM) and 2nd (PM) milk weights on it, in pounds to one decimal.
_Avoid_: Weigh sheet, test sheet

**DHIR sample number**:
A doe's row number on the lab's barn sheet, set once and kept from test to test, so the test sheet lists does in the same order as the lab's paper.
_Avoid_: Cow number, row, position

**Previous milking**:
The milking before the test day's first one: the evening (PM) milking the day before. The form asks for its start and stop times so the lab can work out the 24-hour period.
_Avoid_: Last milking, prior milking

**Milking start/stop**:
When a milking began and ended, as written on the Owner's Options form. Taken from the first and last time a weight was entered for that milking, and corrected by hand for that day when that's wrong.
_Avoid_: Milking window, milking time

**New to test**:
A doe in milk on a test day that has no result on any earlier DHIR test, so she isn't on the lab's barn sheet yet and goes under New Cow Enrollment.
_Avoid_: New cow, new enrollment, fresh doe
