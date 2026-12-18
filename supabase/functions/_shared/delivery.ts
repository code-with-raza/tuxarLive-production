export const MIN_DELIVERY_WORKING_DAYS = 7;
export const MAX_DELIVERY_WORKING_DAYS = 10;
export const DELIVERY_ESTIMATE_EN = "Estimated delivery: 7–10 working days.";

export const DELIVERY_OPTIONS = [
  { id: "UPS", name: "UPS", minDays: 7, maxDays: 14, pricePence: 0 },
  { id: "DHL", name: "DHL", minDays: 7, maxDays: 14, pricePence: 0 },
  { id: "DPD", name: "DPD Geopost", minDays: 7, maxDays: 10, pricePence: 0 },
] as const;
export const DELIVERY_COUNTRIES = [
  { code: "GB", name: "United Kingdom" }, { code: "DE", name: "Germany" },
  { code: "ES", name: "Spain" }, { code: "FR", name: "France" }, { code: "IT", name: "Italy" },
] as const;
export function getDeliveryCountry(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  return DELIVERY_COUNTRIES.find(country => country.name.toLowerCase() === normalized || country.code.toLowerCase() === normalized || (country.code === "GB" && normalized === "uk"));
}
export function getDeliveryOption(id: unknown) {
  return DELIVERY_OPTIONS.find(option => option.id === id);
}
export function orderDeliveryEstimate(courier: unknown) {
  const option = DELIVERY_OPTIONS.find(item => item.id === courier || item.name === courier);
  return option ? `${option.name}: ${option.minDays}–${option.maxDays} working days.` : DELIVERY_ESTIMATE_EN;
}

/** Count Monday–Friday after the order date; never use calendar-day offsets. */
export function addWorkingDays(start: Date, days: number): string {
  if (!Number.isFinite(start.getTime()) || !Number.isInteger(days) || days < 0) throw new Error("Invalid delivery date");
  const date = new Date(start.getTime());
  for (let count = 0; count < days;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) count += 1;
  }
  return date.toISOString().slice(0, 10);
}

// England and Wales bank holidays. Other markets retain weekday estimates.
const bankHolidays = new Set([
  "2026-01-01","2026-04-03","2026-04-06","2026-05-04","2026-05-25","2026-08-31","2026-12-25","2026-12-28",
  "2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-27","2027-12-28",
]);
export function estimatedDeliveryWindow(start = new Date(), maxDays: number = MAX_DELIVERY_WORKING_DAYS, country = "") {
  const uk = getDeliveryCountry(country)?.code === "GB";
  const zone = uk ? "Europe/London" : country ? "Europe/Paris" : "UTC";
  const date = new Date(new Intl.DateTimeFormat("sv-SE",{timeZone:zone}).format(start)+"T00:00:00Z");
  function after(days:number) {
    let result = addWorkingDays(date,days);
    if (uk) {
      for (const holiday of bankHolidays) {
        if (holiday > date.toISOString().slice(0,10) && holiday <= result) result = addWorkingDays(new Date(result),1);
      }
    }
    return result;
  }
  return {
    from: after(MIN_DELIVERY_WORKING_DAYS),
    to: after(maxDays),
  };
}
