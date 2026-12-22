/**
 * Bank holidays in England and Wales, from https://www.gov.uk/bank-holidays.json
 * (checked 22/12/2026). The New overtime ask marks them so a supervisor sees before
 * publishing that the day is paid at the holiday rate.
 *
 * Kept here rather than fetched: the app's pages may not call outside hosts, and the
 * list changes once a year. When a year runs out, add the next one from the same file.
 */
export const UK_BANK_HOLIDAYS: Readonly<Record<string, string>> = Object.freeze({
  "2026-01-01": "New Year's Day",
  "2026-04-03": "Good Friday",
  "2026-04-06": "Easter Monday",
  "2026-05-04": "Early May bank holiday",
  "2026-05-25": "Spring bank holiday",
  "2026-08-31": "Summer bank holiday",
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (substitute day)",
  "2027-01-01": "New Year's Day",
  "2027-03-26": "Good Friday",
  "2027-03-29": "Easter Monday",
  "2027-05-03": "Early May bank holiday",
  "2027-05-31": "Spring bank holiday",
  "2027-08-30": "Summer bank holiday",
  "2027-12-27": "Christmas Day (substitute day)",
  "2027-12-28": "Boxing Day (substitute day)",
});

/** The holiday's name, or null for an ordinary day. */
export const bankHoliday = (isoDate: string): string | null => UK_BANK_HOLIDAYS[isoDate] ?? null;
