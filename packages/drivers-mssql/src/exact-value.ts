type SqlDate = Date & { nanosecondsDelta?: number };

// The driver returns every date type as a JavaScript date in UTC and keeps the
// digits below a millisecond in `nanosecondsDelta` (a fraction of a second).
const fractionOf = (value: SqlDate): string => {
  const ticks = Math.round((value.nanosecondsDelta ?? 0) * 1e7);
  const digits = `${String(value.getUTCMilliseconds()).padStart(3, "0")}${String(ticks).padStart(4, "0")}`;
  const kept = digits.replace(/0+$/, "");
  return kept ? `.${kept}` : "";
};

const dateOf = (value: SqlDate): string => value.toISOString().slice(0, 10);

const timeOf = (value: SqlDate): string =>
  `${value.toISOString().slice(11, 19)}${fractionOf(value)}`;

const dateText = (value: SqlDate, typeName: string): string => {
  switch (typeName) {
    case "date": {
      return dateOf(value);
    }
    case "time": {
      return timeOf(value);
    }
    case "datetimeoffset": {
      return `${dateOf(value)}T${timeOf(value)}Z`;
    }
    default: {
      return `${dateOf(value)} ${timeOf(value)}`;
    }
  }
};

export const exactValue = (value: unknown, typeName: string): unknown => {
  if (value instanceof Date) {
    return dateText(value, typeName.toLowerCase());
  }
  return Buffer.isBuffer(value) ? `0x${value.toString("hex")}` : value;
};
