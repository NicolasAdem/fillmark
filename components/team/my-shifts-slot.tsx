import { MyShifts } from "@/components/schedule/my-shifts";
import type { MemberSummary } from "@/lib/data/types";
import type { ScheduleRow, TeamRow } from "@/lib/types";

export interface MyShiftsSlotProps {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person (null when signed out in demo mode). */
  me: MemberSummary | null;
  /** The latest schedule that can be reviewed. */
  schedule: ScheduleRow;
}

/** The team home hands over to the views agent's `MyShifts` once a schedule exists. */
export function MyShiftsSlot(props: MyShiftsSlotProps) {
  return <MyShifts {...props} />;
}
