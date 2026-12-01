const SESSION_GREETING_KEY = "pgsms-dashboard-greeting-format";

const campusTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  weekday: "long",
  hour: "numeric",
  hourCycle: "h23",
});

type GreetingContext = {
  timeOfDay: string;
  weekday: string;
  nameAddress: string;
};

const greetingFormats: ((context: GreetingContext) => string)[] = [
  ({ timeOfDay, nameAddress }) => `Good ${timeOfDay}${nameAddress}!`,
  ({ timeOfDay, nameAddress }) => `Welcome back${nameAddress}.\nGood ${timeOfDay}!`,
  ({ weekday, timeOfDay, nameAddress }) => `Happy ${weekday} ${timeOfDay}${nameAddress}!`,
  ({ timeOfDay, nameAddress }) => `Good ${timeOfDay}${nameAddress}. Glad you’re here!`,
];

let pageGreetingFormat: number | undefined;

export function getPageGreetingFormat() {
  // Dashboard navigation and background data refreshes share the current page's greeting.
  if (pageGreetingFormat !== undefined) return pageGreetingFormat;

  try {
    const previous = Number(window.sessionStorage.getItem(SESSION_GREETING_KEY) ?? -1);
    pageGreetingFormat = Number.isInteger(previous) && previous >= 0 && previous < greetingFormats.length
      ? (previous + 1) % greetingFormats.length
      : 0;
    window.sessionStorage.setItem(SESSION_GREETING_KEY, String(pageGreetingFormat));
  } catch {
    pageGreetingFormat = Math.floor(Math.random() * greetingFormats.length);
  }

  return pageGreetingFormat;
}

export function getWorkspaceGreeting(updatedAt: string, displayName?: string, format = 0) {
  const parts = campusTime.formatToParts(new Date(updatedAt));
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
  const name = displayName?.trim().replace(/\s+/g, " ");
  const timeOfDay = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";

  return (greetingFormats[format] ?? greetingFormats[0])({
    timeOfDay,
    weekday,
    nameAddress: name ? `, ${name}` : "",
  });
}
