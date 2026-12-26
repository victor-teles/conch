import type { FormatContext } from "./card-format.ts";
import type { ColumnFormat } from "./card-spec.ts";

import {
  currencySymbol,
  DEFAULT_FORMAT_CONTEXT,
  formatValue,
} from "./card-format.ts";
import { exactText, groupDigits, isPlainNumber } from "./exact-text.ts";

const WHOLE_DAY =
  /^\d{4}-\d{2}-\d{2}(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00(?::?00)?)?)?$/;
const WHOLE_MONTH = /^\d{4}-\d{2}-01/;
const TRAILING_ZEROS = /0+$/;
const PERCENT_DIGITS = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 6,
});

const money = (text: string, code: string): string => {
  const [whole = "", fraction = ""] = groupDigits(text.replace("-", "")).split(
    "."
  );
  const kept = fraction.replace(TRAILING_ZEROS, "");
  const cents = kept ? `.${kept.padEnd(2, "0")}` : "";
  return `${text.startsWith("-") ? "-" : ""}${currencySymbol(code)}${whole}${cents}`;
};

const formatNumberCell = (
  text: string,
  format: ColumnFormat,
  context: FormatContext
): string => {
  switch (format.kind) {
    case "currency": {
      return money(text, format.currency ?? "USD");
    }
    case "percent": {
      return `${PERCENT_DIGITS.format(Number(text) * context.percentScale)}%`;
    }
    case "integer":
    case "compact": {
      return groupDigits(text);
    }
    default: {
      return text;
    }
  }
};

// A table cell. Charts and headline numbers may round; a table is where people
// check a value, so it never drops digits, time or structure. Null means NULL.
export const formatCell = (
  value: unknown,
  format?: ColumnFormat,
  context: FormatContext = DEFAULT_FORMAT_CONTEXT
): string | null => {
  if (value === null || value === undefined) {
    return null;
  }
  const text = exactText(value);
  if (!format) {
    return text;
  }
  if (format.kind === "date") {
    return WHOLE_DAY.test(text) ? formatValue(text, format) : text;
  }
  if (format.kind === "month") {
    return WHOLE_DAY.test(text) && WHOLE_MONTH.test(text)
      ? formatValue(text, format)
      : text;
  }
  return isPlainNumber(text) ? formatNumberCell(text, format, context) : text;
};
