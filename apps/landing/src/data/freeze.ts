export const PLAN_DAYS = 30;
/** The break of the example starts on this day of the plan. */
export const BREAK_AFTER = 10;

const DAY = 86_400_000;

/** A frozen subscription ends later by exactly the time that it was frozen. */
export function planWithBreak(today: Date, breakDays: number) {
  const end = new Date(today.getTime() + (PLAN_DAYS + breakDays) * DAY);
  const total = PLAN_DAYS + breakDays;
  return {
    end,
    before: BREAK_AFTER / total,
    pause: breakDays / total,
    after: (PLAN_DAYS - BREAK_AFTER) / total,
  };
}
