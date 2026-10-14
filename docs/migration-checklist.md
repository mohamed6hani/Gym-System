# Migration Checklist

## Expected source columns

- `ID`
- `Name`
- `Phone Number`
- `Membership Plan`
- `Notes`

## Preparation

1. Normalize plan names in the source Excel file to match the plans configured in PulseDesk.
2. Remove duplicate rows where the same member appears multiple times.
3. Make sure every imported row has:
   - a member name
   - a phone number

## Import workflow

1. Open the `Import & Export` tab as owner.
2. Upload the Excel file.
3. Review the preview counts:
   - total rows
   - valid rows
   - blocked rows
4. Fix blocked rows in Excel if the preview shows missing names, missing phones, or unknown plans.
5. Upload again until the preview is clean enough.
6. Commit the import.

## Duplicate logic

A row is skipped if:

- the same legacy ID already exists, or
- the same full name and phone already exist together

## After import

1. Search for a few known members.
2. Open one imported member and confirm the assigned plan.
3. Print a QR card.
4. Test one manual check-in.
5. Test one renewal for an imported member.
