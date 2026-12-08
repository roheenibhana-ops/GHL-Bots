/**
 * A look over every contact's status tags, for the clean up the owner asked for (2026-12-08). Counting is read only.
 * The only change it can make is the safe one: a second spelling of the lost tag is swapped for the proper one.
 * Anything where two tags disagree is counted and listed for a person, never guessed.
 */
import type { Account } from "./types";
import { LOST_TAGS } from "./flowlive";

export interface TagLook { respell: string[]; issues: string[] }
/** What is wrong with one contact's tags. Pure. */
export function tagLook(a: Account, raw: string[] | undefined): TagLook {
  const tags = (raw ?? []).map((t) => t.trim().toLowerCase());
  const has = (t: string) => tags.includes(t);
  const [lost, ...others] = LOST_TAGS[a];
  const respell = others.filter(has);
  const isLost = has(lost) || respell.length > 0;
  const won = a === "dunzo" ? "dunzo won" : "lights won", otherWon = a === "dunzo" ? "lights won" : "dunzo won", otherLost = a === "dunzo" ? "lights lost" : "dunzo lost";
  const issues: string[] = [];
  if (has("job scheduled") && has("job unscheduled")) issues.push("job scheduled and job unscheduled together");
  if (isLost && (has("job scheduled") || has("job unscheduled"))) issues.push("lost with a job tag");
  if (isLost && has("quote approved")) issues.push("lost with quote approved");
  if (isLost && has(won)) issues.push("lost and won together");
  if (has(otherWon)) issues.push("the other company's won tag");
  if (has(otherLost)) issues.push("the other company's lost tag");
  return { respell, issues };
}
