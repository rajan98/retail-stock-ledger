import { ClockIcon, LockIcon } from "lucide-react";
import { DateText } from "@/components/shared/date-text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { OrgStatus } from "@/core/tenancy/types";

type Props = { status: OrgStatus; trialEndsAt: Date | null; timeZone: string };

/** Trial and suspended notices above the page content (spec 05 §2.2). */
export function OrgStatusBanner({ status, trialEndsAt, timeZone }: Props) {
  if (status === "suspended") {
    return (
      <Alert variant="destructive" className="mb-4 print:hidden">
        <LockIcon />
        <AlertTitle>Organization suspended</AlertTitle>
        <AlertDescription>You can view data, but changes are not allowed.</AlertDescription>
      </Alert>
    );
  }
  if (status === "trial") {
    return (
      <Alert className="mb-4 print:hidden">
        <ClockIcon />
        <AlertTitle>Trial period</AlertTitle>
        {trialEndsAt ? (
          <AlertDescription>
            Your trial ends on <DateText value={trialEndsAt} timeZone={timeZone} />.
          </AlertDescription>
        ) : null}
      </Alert>
    );
  }
  return null;
}
