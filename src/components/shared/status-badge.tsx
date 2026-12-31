import { cn } from "cn";
import { Badge } from "@/components/ui/badge";

const TONE_CLASSES = {
  gray: "bg-muted text-muted-foreground",
  green: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

export type StatusTone = keyof typeof TONE_CLASSES;

// Spec 06 §3 colors, plus organization, user and membership statuses.
const STATUS_TONES: Record<string, StatusTone> = {
  draft: "gray",
  posted: "green",
  cancelled: "red",
  partial: "amber",
  unpaid: "red",
  paid: "green",
  active: "green",
  trial: "amber",
  suspended: "red",
  disabled: "gray",
  inactive: "gray",
};

export type StatusBadgeProps = {
  status: string;
  /** Defaults to the status with a capital first letter. */
  label?: string;
  /** Overrides the color chosen from the status. */
  tone?: StatusTone;
};

/** A status as colored text, so color is never the only signal. */
export function StatusBadge({ status, label, tone }: StatusBadgeProps) {
  return (
    <Badge
      className={cn(TONE_CLASSES[tone ?? STATUS_TONES[status] ?? "gray"], status === "cancelled" && "line-through")}
    >
      {label ?? status.charAt(0).toUpperCase() + status.slice(1).replaceAll("_", " ")}
    </Badge>
  );
}
