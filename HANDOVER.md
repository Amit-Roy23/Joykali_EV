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
- **Chassis, motor and battery numbers are optional** (purchase entry and opening stock). A vehicle
  without a chassis number gets a temporary tag **TBA-000123** so it can still be picked, moved and
  sold. Type the real number later on the vehicle's page (*Correct details*). After the sale, numbers
  that were never recorded can still be filled in; a number already on the invoice cannot be changed.
  Invoices print "Not recorded" instead of the tag.
- **The colour is optional too** — nothing on a vehicle row is mandatory. A blank colour is saved as
  "Not stated" and can be corrected later (until the vehicle is sold). In opening stock every row is
  one vehicle, even a completely blank one.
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
