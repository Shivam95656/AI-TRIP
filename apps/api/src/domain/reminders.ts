import { DateTime } from "luxon";
export function activityReminderWindow(
  date: string,
  startTime: string,
  timezone: string,
  now = Date.now(),
) {
  const start = DateTime.fromISO(`${date}T${startTime}`, { zone: timezone });
  if (!start.isValid) return false;
  const delta = start.toMillis() - now;
  return delta >= 0 && delta <= 30 * 60 * 1000;
}
