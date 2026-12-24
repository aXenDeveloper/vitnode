const FIELD_RANGES = [
  { min: 0, max: 59 }, // second
  { min: 0, max: 59 }, // minute
  { min: 0, max: 23 }, // hour
  { min: 1, max: 31 }, // day
  { min: 1, max: 12 }, // month
  { min: 0, max: 7 }, // weekday: 0 and 7 are both Sunday
];

export function validateCronSchedule(schedule: string): boolean {
  if (typeof schedule !== "string") return false;

  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5 && parts.length !== 6) {
    return false;
  }

  // The seconds field is optional.
  const ranges = parts.length === 6 ? FIELD_RANGES : FIELD_RANGES.slice(1);

  return parts.every((part, index) => {
    const { max, min } = ranges[index];

    return validateCronField(part, min, max);
  });
}

/**
 * Validates a single cron field
 * Supports: asterisk, numbers, ranges (1-5), steps (star/5, 1-10/2), and lists (1,2,3)
 */
function validateCronField(field: string, min: number, max: number): boolean {
  if (field === "*") {
    return true;
  }

  if (field.includes(",")) {
    return field
      .split(",")
      .every(item => validateCronField(item.trim(), min, max));
  }

  if (field.includes("/")) {
    const [range, step] = field.split("/");
    const stepNum = parseInt(step, 10);

    if (isNaN(stepNum) || stepNum <= 0 || stepNum > max) {
      return false;
    }

    return validateCronField(range, min, max);
  }

  if (field.includes("-")) {
    const [start, end] = field.split("-");
    const startNum = parseInt(start, 10);
    const endNum = parseInt(end, 10);

    return startNum >= min && startNum <= endNum && endNum <= max;
  }

  const num = parseInt(field, 10);

  return num >= min && num <= max;
}
