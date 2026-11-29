# Handing Joykali EV over to the client

This is done once, from the browser, in about 10 minutes. Nothing has to be run on a computer.

## 1. Switch the setup on (Vercel)

Vercel → the project → **Settings → Environment Variables**. Add or change:

| Name | Value |
|---|---|
| `SETUP_KEY` | A long secret you make up (12+ characters), e.g. `JK-Handover-7c91e2f04b` — share it only with the person doing the setup |
| `NEXT_PUBLIC_DEMO_MODE` | `false` (or delete it) — hides the demo-login buttons |
| `NEXT_PUBLIC_APP_URL` | `https://www.joykaliev.online` — used in the QR codes on ID cards and certificates |

Then **Deployments → ⋯ → Redeploy**.

## 2. Run the setup (browser)

Open **https://www.joykaliev.online**. While setup is waiting, every page goes to **/setup**.

1. Enter the **setup key**.
2. **Existing data** — choose:
   - **Start fresh — erase all demo / test data** (normal for handover). Type `ERASE` to confirm.
     Every sale, vehicle, dealer, employee, payroll, voucher, uploaded file and login is deleted.
     The basics are created again: roles and permissions, departments, a General shift
     (09:30–18:30, Sunday off), leave types (CL 12, SL 7, EL 15, unpaid), national holidays,
     designations (posts), a *Cash in hand* and a *Main bank account*, and the ASM / FSE payout
     structure from Joykali's sheet.
   - **Keep the existing data** — only the company details and the Admin login change.
3. **Company** — name, address, GSTIN, PAN, phone, email (all can be changed later in Settings).
4. **Admin login** — the owner's own name, mobile, email and password (10+ characters, letters and
   numbers). The demo password is not accepted.
5. Click **Erase demo data and set up**.

When it finishes:

- the setup page closes **for good** (it cannot be run again, even with the key);
- everybody who was signed in before is signed out;
- sign in with the new Admin email and password.

## 3. After setup

1. In Vercel, **delete `SETUP_KEY`** (not needed any more) and redeploy.
2. In the software, as Admin, in this order:
   1. **Settings** — check the company, invoice bank details and terms.
   2. **Accounts** — rename *Main bank account* to the real bank and set the opening balances.
   3. **Warehouses**, **Models & Pricing**, **Parts & Accessories**, **Suppliers**.
   4. **Territories** — zones → districts → areas.
   5. **Employees** — add the Business Head, Managing Partner, ASMs, FSEs, Accounts, HR …
      (each gets their own login; they change the password on first sign-in).
   6. **Field team areas** — give ASMs their districts and FSEs their areas.
   7. **Distributors / Dealers / Outlets**.
   8. **Purchases** — enter the opening stock as a purchase (or the first real purchase).
   9. **Accounts → Cash handover** — hand the cash box to the cashier.

## Add, edit and delete — how it works

- **Master records** (suppliers, warehouses, models, items, territories, outlets, departments,
  shifts, holidays, leave types, dealers, distributors, fleet, employees, cash/bank accounts,
  draft schemes) can be **added, edited and deleted**.
- **Delete is allowed only while nothing uses the record.** If a supplier already has purchases, a
  dealer has sales, an employee has payslips or attendance, and so on, the delete is refused and the
  screen says where it is used — mark it **inactive** instead: it stays in old records but is no
  longer offered for new ones.
- **Money records are never deleted** — sales, tax invoices, parts bills, vouchers, expenses and
  payment requests are **cancelled** (with a reason), so the books and GST records stay complete.
- **A purchase entered by mistake** can be removed while nothing from it has been used (no payment,
  every vehicle and part still in stock and unmoved); the stock is reversed.
- **Vehicle details** (chassis, motor, battery number, colour) can be corrected until the vehicle is
  sold, with a reason.
- Every add, edit, delete and cancel is in **Settings → Audit log**.

## If something goes wrong

- *"Setup is not switched on"* — `SETUP_KEY` is missing or shorter than 12 characters; add it and
  redeploy.
- *"Wrong setup key"* — 5 tries per 15 minutes; check the value in Vercel.
- *Setup stopped halfway (network)* — open /setup again: it can be repeated until it has finished
  once.
- *Someone forgot their password / is locked out* — the Admin (or HR / Business Head for their staff)
  opens **Employees → the person → Reset password** and gives a temporary password; they must change it
  when they sign in.
- *The only Admin lost the password* — from a computer with the database connection (`MONGODB_URI` in
  `.env`, see DEPLOY-VERCEL.md): `pnpm setup:admin --password='New-Pass-2026' --reset`, then sign in and
  change it.
