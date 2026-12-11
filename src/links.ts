import type { Env } from "./types";

/** The address customers see on their Dunzo Health Report Card link. Only report pages are served there. Set REPORT_URL to change it. */
export const reportOrigin = (env: Env): string =>
  ((env as unknown as Record<string, string | undefined>).REPORT_URL ?? "https://report.dunzogutters.com").replace(/\/$/, "");

/** True when a request came in on the customer report address and asks for anything but a report page. Pure. */
export const offLimits = (hostname: string, pathname: string): boolean =>
  hostname.startsWith("report.") && !(pathname.startsWith("/r/") || (pathname.startsWith("/c/") && !hostname.includes("santaslights"))); // report cards are Dunzo's

/** The worker's own public address, for team only pages (never the customer report address). Set PUBLIC_URL to change it. */
export const workerOrigin = (env: Env): string =>
  ((env as unknown as Record<string, string | undefined>).PUBLIC_URL ?? "https://ghl-bots.roheeni-bhana.workers.dev").replace(/\/$/, "");
