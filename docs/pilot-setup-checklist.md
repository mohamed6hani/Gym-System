# Pilot Setup Checklist

## Before install

- Confirm the gym is single-branch.
- Confirm one owner user and one receptionist user.
- Collect the current membership plans and prices.
- Collect the current member Excel sheet.
- Confirm the front-desk PC will host the app.
- Confirm the owner and reception devices are on the same local network.

## Install steps

1. Install Node.js 22+ on the host machine.
2. Run `npm ci` and copy `.env.example` to `.env`.
3. Run `npm run build`.
4. Run `npm start`.
5. Open `http://localhost:4100`.

## Setup wizard

1. Enter Arabic and English gym names.
2. Enter phone and address.
3. Create owner credentials.
4. Create receptionist credentials.
5. Confirm starter plans or edit them.
6. Decide whether to preload demo data.

## After setup

1. Sign in as owner.
2. Review the plan list.
3. Import the member Excel file.
4. Review blocked rows in the import preview.
5. Commit valid rows.
6. Print one QR card and test one check-in.
7. Record one payment and print the receipt.
8. Confirm the owner dashboard totals changed correctly.

## Handover

- Give the owner account to the gym owner only.
- Give the receptionist account to the front desk.
- Explain that backups are written locally to `backups/`.
- Show how to export members, payments, and check-ins.
- For access from other LAN devices, set `HOST=0.0.0.0` in `.env` and restart. Camera scanning on those devices requires HTTPS; manual check-in is available.
