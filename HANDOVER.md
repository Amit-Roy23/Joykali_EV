# Handing Joykali EV over to the client

Done once, from the browser. Nothing has to be run on a computer.

## 1. Vercel (before handing over)

Vercel → the project → **Settings → Environment Variables**:

| Name | Value |
|---|---|
| `SETUP_KEY` | A secret you make up, 12+ characters (e.g. `JK-Handover-7c91e2f04b`). Give it only to the owner. |
| `NEXT_PUBLIC_DEMO_MODE` | `false` (or delete it) |
| `NEXT_PUBLIC_APP_URL` | `https://www.joykaliev.online` |

Then **Deployments → ⋯ → Redeploy**.

## 2. First open — the owner does this

Open **https://www.joykaliev.online**. Until setup is done, every page opens the setup screen.

1. **Setup key** — type the `SETUP_KEY`.
2. **Admin login** — the owner's name, mobile, email and a **new password** (10+ characters, letters
   and numbers).
3. Click **Clear demo data and create Admin**.

What happens:

- **All demo / test data is deleted** — every sale, vehicle, dealer, distributor, employee and login,
  payroll, voucher, uploaded file and notification. Document numbers start again from 0001.
- The basics a working system needs are created fresh: roles and permissions, departments, a General
  shift (09:30–18:30, Sunday off), leave types (CL 12, SL 7, EL 15, unpaid), national holidays,
  designations (posts), a *Cash in hand* and a *Main bank account*, and the ASM / FSE payout structure.
- Everybody signed in before is signed out; the demo logins no longer exist.
- The setup screen closes **for good** — it cannot run again, even with the key.

After that, in Vercel, delete `SETUP_KEY` and redeploy (optional — the page stays closed anyway).

## 3. The Admin signs in and sets up everyone

The dashboard shows a red reminder until the company details are filled in.

1. **Settings** — company address, PIN, GSTIN, PAN, phone, invoice bank details (printed on invoices).
2. **Employees → Add employee** — for every person (Managing Partner, Business Head, HR, Accounts,
   ASMs, FSEs, store keeper, showroom counter, staff): their email is the login, and the Admin types
   their **password**. Leave *"Ask them to choose their own password at the first sign-in"* ticked so
   only they know their final password.
3. **Dealers / Distributors → the partner → Portal logins → Add login** — the partner's email and
   password the same way.
4. Then: Accounts (bank name), Warehouses, Models & Pricing, Parts & Accessories, Suppliers,
   Territories, Field team areas, Outlets.
5. **Opening figures** (what you already had on the start date):
   - **Accounts → Opening Balances** — cash counted in the box and each bank's statement balance,
     with the start date.
   - **Stock → Stock Adjustment & Opening → Opening stock — vehicles** — vehicles already in the
     warehouse (chassis, motor, battery, colour) with the cost per vehicle; **Opening stock — parts**
     for parts, accessories, batteries and chargers with their cost.
   Then start entering purchases and sales.

Forgot a password? **Employees → the person → Reset password** (or **Portal logins → ✎** for a
partner). It also unlocks a login locked after wrong tries. The person sets their own at the next
sign-in. Password rule everywhere: at least 8 characters (10 for the Admin), letters and numbers,
not the demo password.

## Add, edit and delete — how it works

- **Master records** — suppliers, warehouses, models, items, territories, outlets, departments,
  shifts, holidays, leave types, dealers, distributors, fleet, employees, cash/bank accounts, draft
  schemes, logins — can be **added, edited and deleted**.
- **Delete is allowed only while nothing uses the record.** If a supplier has purchases, a dealer has
  sales, an employee has payslips or attendance, the delete is refused and the screen says where it is
  used — mark it **inactive** instead: it stays in old records but is not offered for new ones.
- **Money records are never deleted** — sales, tax invoices, parts bills, vouchers, expenses, payment
  requests are **cancelled** with a reason, so the books and GST records stay complete.
- **A purchase entered by mistake** can be removed while nothing from it is used (no payment, every
  vehicle and part still in stock and unmoved); the stock is reversed.
- **Vehicle details** (chassis, motor, battery number, colour) can be corrected until it is sold.
- **Stock adjustment** — *Stock → Stock Adjustment & Opening*: type the physically counted quantity
  and the difference is posted as "found" or "shortage"; a vehicle can be marked missing / stolen /
  written off and brought back if found. Every adjustment has a JKSA number in the register.
- **Field team areas** — an ASM is given districts (one ASM per district); an FSE is given whole
  districts or single areas inside their ASM's districts (several FSEs can share a district).
- **Posts** — *People → Posts & Designations*: add a new post any time (name, 2–4 letter ID prefix,
  access level), edit it, switch it off, or delete it while nobody has ever held it. **People** on a
  post shows who holds it now, who is leaving, who held it before and every hand-over.
- **Someone leaves and a new person joins the same post** — on the post press **People → Hand over**
  next to the leaver → **Add the new person first** (the form opens with the same post and manager)
  → after saving you come back with the new person chosen → **Hand over**. Their areas, manager,
  team, dealers / distributors, showroom / warehouse and incentive schemes move to the new person
  with dated history. Cash is not moved this way — hand the cash box over under *Accounts → Cash
  Handover*. Handing over from someone who is still working (a transfer) needs an extra tick.
- **Employee documents** — *Add employee* has a **Joining documents** box: photo, Aadhaar card (with
  the number), PAN card and appointment letter. They can also be added later on the person's page
  (**Documents & joining papers**), and each employee can upload their own under *My HR → Profile*.
  The Aadhaar number is checked (check digit) and cannot belong to two employees; PAN must look like
  ABCDE1234F. A new upload replaces the old copy (kept under history). HR verifies each paper — not
  the person who uploaded it. A verified paper cannot be deleted, only replaced. *Employees →
  Documents due* lists everyone still missing one of the four papers.
- **Company documents** — *Insights & Admin → Company Documents* (also linked from Company Settings):
  trade licence, PAN, GST certificate, Udyam, partnership deed, shop licence, PF / ESI registration,
  professional tax, cancelled cheque, OEM agreement, insurance and others. GSTIN, PAN and Udyam numbers
  are checked, and the GSTIN must carry the company PAN. Give the *valid till* date for papers that
  expire: the dashboard warns 30 days ahead and after expiry. Admin and Accounts upload; HR can view.
- **Dealer / distributor papers** — the KYC box now also takes the **Udyam certificate** and shows
  trade licence, PAN, GST and Udyam at the top. A GST certificate must match the GSTIN on the
  dealer's record, and the PAN must be the one inside that GSTIN.
- **A paper that is not in the list (+ Add a new document type)** — in any upload window (Company
  Documents, a dealer / distributor's KYC box, an employee's papers) open the *Document* list and pick
  **+ Add a new document type…** at the bottom. Give the name (e.g. *Fire NOC*, *Shop rent agreement*,
  *Driving licence*) and tick what it needs: a number, a valid-till date (dashboard warns before
  expiry), several current copies, and whether **everyone should have it** (then it shows on the
  checklist and in *Documents due*). The new type is selected at once and can be uploaded straight
  away. All types are listed under *Settings → Document types* (company / dealer / employee tabs):
  rename, change the ticks, **switch off** a type that is no longer needed (old uploads stay), or
  **delete** one that was never used. Duplicate names (also of built-in types) are refused. Who can
  add: Admin / Accounts for company papers, KYC / dealer managers for dealer papers, HR for employee
  papers. Employees and dealers themselves cannot add types.
- Files: PDF, JPG, PNG or WebP up to 4 MB (phone photos are made smaller before upload). The file
  itself is checked — a renamed file that is not really a PDF / image is refused.
- **Salary** — *Employees → the person → Salary*: revise up or down (with bank and PAN); a revision
  waiting for approval can be **edited** (approvals start again) or **withdrawn**.
- **Without-GST items** — in the item master tick **Without GST item**. Buying it adds no GST (the
  purchase line is locked at "Without GST"). Selling it makes a **Bill of Supply** (no GST, own number
  series JKBS/…) instead of a GST invoice. Without-GST and GST items cannot be on the same bill — make
  two bills. A without-GST item cannot be added to a vehicle's GST invoice; bill it under Parts &
  Accessories Sale. Switching an item between GST and without-GST is a rate change (needs rate
  permission, kept in the rate history).
- **The chassis number is required** on every vehicle (purchase entry, opening stock, *Correct
  details*). Motor, battery and charger numbers are optional: type them later on the vehicle's page
  (*Correct details*); after the sale, numbers never recorded can still be filled in. Vehicles left
  with an old temporary tag (TBA-…) from before must get their real chassis number before they can
  be sold.
- **The colour is optional** — a blank colour is saved as "Not stated" and can be corrected later
  (until the vehicle is sold). In opening stock, a row counts once anything is typed in it.
- **Every document type has its own tile** on Company Documents, a dealer's / distributor's KYC box and
  an employee's papers — required ones first (red while missing), the rest "not uploaded — tap to
  upload", and any type added under *Settings → Document types* appears there at once. Tap a tile to
  upload that paper.
- **Attendance** — the **Managing Partner never marks attendance**: no punch, not in the team / roster
  / register views, and never any loss of pay for absence. HR can set anyone else to the same with
  *Attendance → No attendance* on the person's HR panel.
- **Phones using Chrome "Translate" (e.g. Bengali)** — the app is now protected against the crash this
  caused ("This screen could not open"). If any screen still fails, the reason is recorded under
  *Settings → Audit log → Screen errors (from phones)*.
- Every add, edit, delete and cancel is recorded in **Settings → Audit log**.

## Supplier payments, credit notes, warranty, access

- **Sign in with the employee ID** — staff type their ID (e.g. `JKE-FSE-0001`; `jkefse0001` also
  works) or their email. The login page remembers the last ID on that phone.
- **Supplier Payments** (Purchases menu) — *Pay supplier*: amount, from which cash/bank account,
  NEFT/RTGS/IMPS/UPI/cheque and its UTR / cheque no. The payment is set against the oldest unpaid
  bills (opening balance first); anything extra stays as an advance for the next bill. *Supplier
  balances* shows what is owed to each supplier; click a supplier for its full statement (bills,
  payments, credit notes, running balance), the unpaid bills and the **Opening** owed before the
  software. A payment entered by mistake is **cancelled** (with a reason) — never deleted — and the
  bills and the bank book go back as they were.
- **On account** — in *Set against* choose **On account** to pay a supplier (or enter a credit / debit
  note) without setting it against any bill. It lowers what we owe at once but stays as a credit on
  the supplier's account; new bills do not use it automatically. Later, on the supplier's page, click
  **Set against bills** on that line (oldest bills or a chosen bill). **Change** on any payment / note
  moves it to another bill or back on account.
- **Credit & debit notes** (Accounts → Credit & debit notes; also buttons on Dealer Payments, Supplier
  Payments, the supplier page and the dealer / distributor ledger) — the form asks the **taxable
  value** and **GST rate**; GST and the total are worked out (GST can be typed for an odd amount).
  Save always answers: if something is missing it says what.
  - *Debit note to a dealer / distributor* (rate difference, short billing, interest on late payment,
    freight, cheque bounce…): number JKDN/…; their outstanding goes **up** and they are notified.
  - *Debit note to a supplier* (goods returned, short supply, rate billed too high…): our own number
    JKSDN/…; it **reduces** what we owe, set against the bill it is for, the oldest bill or on account.
  - Both show in the P&L under other income (ex-GST) and are cancelled with a reason (a reversing entry).
- **Credit notes** —
  - *Given* to a dealer / distributor (defect, rate difference, scheme, goods returned…): from the
    partner's page → *Account ledger → Credit note*, or the register. Their outstanding falls at once
    and they are notified. A dealer under a distributor gets credit notes from that distributor.
  - *Received* from a supplier: their credit note number and amount (with GST); it reduces what we
    owe that supplier, like a payment.
  - Both show in the P&L (ex-GST) and can be cancelled with a reason.
- **Chassis number is required** on every purchase, opening stock row and vehicle edit, and a vehicle
  cannot be sold until it has its real chassis number. Motor, battery, charger and colour stay optional.
- **Warranty** (Sales menu) — set the periods on **Models & Pricing → model → Customer warranty**
  (vehicle, motor, battery, charger, controller in months, optional km limit). Every vehicle sold to a
  customer — by the company or by a dealer / distributor — gets a warranty card from the sale date;
  the periods print on the invoice. Find a vehicle by chassis, motor/battery number, customer or
  phone. *Log a claim* when a customer reports a problem: the app works out whether that part is still
  covered on that day (and within the km). The service desk (Store manager, BH, MP, Admin) sends it to
  the supplier, then marks it repaired / replaced (new serial number goes on the vehicle and card, the
  end date does not restart) / no fault found, or rejects it with a reason. Cancelling the sale voids
  the card. Dealers and distributors see and claim only for their own customers.
- **FSE sees only their own dealers** — each dealer has an *FSE* (dealer page → Area Management, or
  when adding the dealer). An FSE sees only the dealers assigned to them (or that they appointed while
  no FSE is set), never another FSE's. Admin, MP and BH see all; an ASM sees the dealers of their area.
- **ASM warehouse access** — **Employees → the ASM → Warehouse access**: tick the warehouses that
  ASM may see and sell from. Nothing ticked = all warehouses.

## Staff advances, staff notes, payslip skip, non-GST notes, logo

- **Give an advance / loan for an employee** (HR or Accounts) — **People → Advances, Claims & Staff
  Notes → Give advance / loan**. For someone who could not request it themselves. Same limits and the
  same Business Head → Managing Partner approval (if the BH enters it, their signature is added at
  once). After approval Accounts pays it from the Payments desk; it is recovered from salary as usual.
- **Staff credit / debit notes** — same page → *Credit note* (money owed to the employee: arrears,
  bonus, allowance missed) or *Debit note* (cash short, damage, excess paid, fine). Number JKSTN/….
  It goes into the next payroll that is not locked (or the month you choose): a credit note is added
  to pay, a debit note is deducted, each as its own line on the payslip. A debit note bigger than that
  month's pay takes what is left and the rest is deducted the next month. Booked when the payroll is
  locked; until then it can be cancelled. The employee gets a notification.
- **No payslip for someone** —
  - *One month only*: open the payroll run → **Skip** on that employee → reason. No payslip, no salary,
    no advance instalment that month (claims and staff notes wait for next month). *Include again*
    until the run is locked. Skipping clears the approvals collected so far.
  - *Every month* (paid outside payroll): **Employees → the person → HR record → Payroll: Not on
    payroll**, with the reason. They are listed under "No payslip this month" on every run.
- **Non-GST credit / debit notes** — dealer and supplier note forms have **With GST / Non-GST**. A
  non-GST note asks only the amount; the register shows "Non-GST".
- **Logo** — the gold Joykali EV Mobility seal is used in the app, login page, phone app icon and all
  PDFs (invoices, challans, payslips, ID cards, no-dues).

## Pay rules for days off, quotations

**Pay rules (no work no pay / fixed days off)** — HR → HR setup → “Pay rules for days off”, with a per-person
override on the employee page → HR record → “Pay for days off”.
- *Leave balance* (default): approved paid leave is paid; absence and unpaid leave are loss of pay (LOP).
- *No work, no pay*: only days worked are paid; every leave or absence is LOP and paid leave cannot be applied.
  Weekly offs / holidays stay paid unless “Still pay weekly offs and holidays” is unticked (daily-wage month).
- *Fixed days off a month* (e.g. 2): the first N days of absence / unpaid leave are not cut, the rest are.
  Pro-rated for a mid-month joiner, not carried forward; approved paid leave is still paid on top.
- Late-mark cuts apply under every rule. The same card sets “late marks per half-day cut” and the date
  attendance starts counting for pay. The rule flows into the attendance summary (`applyPayRule` in
  `src/lib/attendance.ts`) and so into the payroll draft's LOP days. Payroll shows “no work, no pay” or
  “x/y free days off used” under each person's paid days.

**Quotations** — Sales → Quotations (anyone who can record a sale or sell parts; they see the same quotes as
their sales: own / team / all). A quotation is a price offer — no stock or money moves.
- To a customer, one of our dealers / distributors (details filled from the master, dealer price list) or any
  business. Lines: vehicle model, part / accessory (HSN & GST from the master) or an “other” line. Rates are
  before GST, discount per line; CGST+SGST or IGST by the buyer's state (from GSTIN). Registration,
  insurance etc. go in “other charges” (no GST). Number series JKQ/yyyy-yy/0001, valid 15 days by default.
- Draft → Mark sent → Customer accepted → Record the sale (one vehicle for a retail customer opens the sale
  form filled with the customer and the quoted price; saving the sale marks the quote converted) or
  “Mark converted” with the invoice / order number. Customer declined / Cancel need a reason.
- A sent quote is changed with **Revise** (new copy JKQ/…-R1, the old one is cancelled as revised); an
  expired or closed one with **Copy as new**. Past “valid until”, a draft / sent quote shows EXPIRED.
- PDF in the invoice layout titled QUOTATION, with the quote's own terms; WhatsApp button sends a summary.

**Login with employee ID** — already in place: staff sign in with the employee ID (`JKE-FSE-0001`,
`jkefse0001` or `jke-fse-0001` all work) or the email, with the same password.

## Speed — keep the database next to the server

Every screen asks the database several questions, and each question travels from the Vercel server to
MongoDB Atlas and back. The app now asks far fewer of them (attendance, dealer, approvals, dashboard
and payroll screens load everything in one go instead of one person / dealer at a time; permissions
are kept in memory for a few seconds), but the distance still decides how fast it feels:

- Open **`https://www.joykaliev.online/api/health`**. `database_roundtrip_ms` should be **under 10**.
  `server_region` shows where Vercel runs (`bom1` = Mumbai).
- If it is much higher (40–250 ms), the Atlas cluster is in another region. Fix: create a new Atlas
  cluster in **AWS Mumbai (ap-south-1)**, copy the data across (Atlas → *Migrate* / `mongodump` +
  `mongorestore`), and change `MONGODB_URI` in Vercel. (Or move Vercel's region to match the cluster:
  `regions` in `vercel.json`.)
- The free Atlas tier (M0) is shared and throttled; a paid tier (M10 or above) is steadier and
  includes backups.
- A change to a role's permissions takes effect at once on the server that saved it and within
  20 seconds everywhere else.

## If something goes wrong

- *"Setup is not switched on"* — `SETUP_KEY` missing or under 12 characters; add it and redeploy.
- *"Wrong setup key"* — 5 tries per 15 minutes; check the value in Vercel.
- *"Setup is already running"* — the button was pressed twice, or setup is still busy. Wait
  2 minutes and open the site again: either it is done (you get the sign-in page) or you can run it again.
- *Setup stopped halfway (network)* — open the site again: setup can be repeated until it has
  finished once.
- *Punch-in refused* — the message says why: location blocked (allow Location for the site/app),
  location too rough (turn on GPS / precise location, or punch from the phone), or an office-mode
  employee too far from the office (HR can set them to *Office + field*).
- *The only Admin lost the password* — from a computer with the database connection (`MONGODB_URI` in
  `.env`, see DEPLOY-VERCEL.md): `pnpm setup:admin --password='New-Pass-2026' --reset`, then sign in
  and change it.

## Choosing who gets a payslip (month end)

- **Payroll → Generate**: the form lists everyone on the payroll, all ticked. Untick anyone who gets no payslip this month and write why (one reason each, or one for all). The button says how many are left out.
- **On a draft / approved run**: "Who gets a payslip (n left out)" at the top opens the same list; saving rebuilds the run (other people's manual adjustments stay; approvals restart). The per-row "Skip" and "Include again" still work.
- Left-out people get no payslip, no salary, no advance instalment; claims and staff notes wait for the next payroll. A locked run cannot be changed.
- Permanently off payroll: employee page → HR record → "Not on payroll".
- API: `GET /api/payroll/candidates?year=&month=`, `POST /api/payroll/runs` with `skip: [{employeeId, reason}]`, `PUT /api/payroll/runs/:id/skip` with the whole list.

## Pay rules: fixed days off and days off without attendance

- **Fixed days off a month** (HR → HR setup → Pay rules; also linked from Settings and Payroll): "These are their only days off (no weekly off)" is ticked by default — every day is a working day and a Sunday not worked uses one of the N days. Untick it to keep the weekly off and give the N days on top. Holidays stay paid. Leave applied by such staff counts Sundays too.
- **Attendance not used for pay** ("Attendance counts for pay from" empty): payroll still applies the rule. Each person on no-work-no-pay or fixed days off shows "days off not entered — Adjust" on the run; HR enters "Days off taken this month" in Adjust and the loss of pay follows (`lopFromDaysOff` in `src/lib/attendance.ts`). The days off are kept when the run is regenerated (`PayrollEntry.daysOff`, `hrAuto.payRule`).
- STANDARD staff keep the plain "LOP days" box.

## Days off per person; quotations for new dealers

- **Days off per person**: HR → HR setup → Pay rules → "Different days off for some staff": pick an employee and a number (0–15, half days) — e.g. 3 or 4 for a good performer. It is stored on the employee (`paidOffsPerMonth`) and puts them on fixed days off even if the company rule is different; "Company rule" clears it. The same box shows on the employee page → HR record whenever the person is on fixed days off.
- **Quotation for a new dealer / distributor**: To = Dealer → "New dealer — not in the system yet": typed name, phone (required), address, GSTIN, state; no dealer record is made (`party.ref` null, shown as "new").
- **Move to dealer** (quotation page, any status except converted / cancelled): puts the quote on a dealer / distributor record — name, GSTIN, state from the master, GST split worked out again, rates kept (a draft may take the dealer price list). Earlier parties are kept in `movedFrom` and the history (MOVED). Works for customer and business quotes too. A dealer's page has a "Quotations" button (`/sales/quotations?party=<id>`).

## Chassis / battery numbers optional at intake, required at sale; invoice description; add vehicle on the sale form; supplier debit notes both ways

- **Chassis number: optional on purchase and opening stock, required to sell.** A vehicle entered
  without one gets a temporary tag **TBA-000123**; it can be counted and moved between warehouses /
  showrooms. Before it is sold the real number is needed:
  - *Record a Sale*: picking a vehicle marked "Chassis not entered yet" shows a **Chassis number \***
    box — the number typed is saved on the vehicle (logged in its history) and printed on the invoice.
  - Delivery orders to dealers / distributors cannot pick a TBA vehicle (auto-pick skips them) and a
    partner cannot sell one — enter it first on *Inventory → vehicle → Correct details*.
  - Opening stock: every row is one vehicle, even a blank one.
- **Battery / charger serial numbers: optional on purchase and opening stock.** Units without one
  get tags **TBA-S000123** (kept on the purchase line). On a sale the tags cannot be picked: the
  serial picker says how many units have no serial and has a box to **type the real serial** —
  that unit takes the typed number. A vehicle's battery taken out with no battery number goes into
  stock on a tag too.
- **Description on the invoice (required)** on *Record a Sale*, under the vehicle. It fills in from
  the model / colour and can be changed; printed on the GST invoice under the model and shown on the
  sale page.
- **Add vehicle / model** button on *Record a Sale* (people with stock rights): a vehicle not in the
  software yet — choose its model or **New model** (saved in Models & Pricing), chassis number
  (required), other numbers optional, cost ex-GST and warehouse. It is entered as stock in hand
  (opening stock) and picked for the invoice at once.
- **Supplier debit notes, both directions.** *Debit note* first asks who made it:
  - **The supplier sent us a debit note** (freight, rate difference, billed short, interest) — their
    DN number is required; it is **added to what we owe** (like a small bill, code JKSDR), paid with
    the bills oldest first (an advance already with them pays it at once); P&L expense line
    "Debit notes from suppliers"; cancelling frees whatever was set against it.
  - **We are raising a debit note on the supplier** (goods returned, short supply, billed too high)
    — as before, it is **taken off what we owe** (JKSDN).
  - Statement labels: "Their debit note" (we owe more column) / "Our debit note" (we owe less);
    Accounts → Credit & debit notes has a "Debit notes from suppliers" tab.

## New item / new model from the purchase entry

- On *New Purchase Inward*, each line's list ends with **➕ New item — not in the list** (parts lines) or
  **➕ New model — not in the list** (vehicle lines), and there is a **+ New item / + New model** link under it.
  - New item: the same form as *Parts & Accessories Stock → Add item* (type, name, HSN, GST, rates,
    serial tracking), starting with the rate typed on the line.
  - New model: name, variant, type, battery, range, selling price, GST, HSN and purchase rate.
  - After saving, it is added to the list and chosen on that line with its rate and GST; the rest of the
    entry stays as typed. Nothing is stocked until the purchase itself is saved.
- Who: stock rights (inventory.manage) as before, **and anyone who may enter purchases** (purchase.create —
  e.g. store managers, accountant). When one of them adds an item or model, Admin and the Business Head get a
  notification to check its selling / dealer rate.
- The same name in any letter case is refused ("… already exists — choose it from the list"), so quick entry
  doesn't create duplicates (items: same name + type; models: same name + variant).
- Fixed: store managers / accountants could not open *New Purchase* at all (the page wanted purchase.manage,
  the server already accepted purchase.create).
