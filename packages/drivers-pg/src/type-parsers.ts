import type { CustomTypesConfig } from "pg";

import { types } from "pg";

// pg turns these into JavaScript dates in this Mac's time zone, which moves the
// day, drops microseconds and has no value for infinity. The text is exact.
const EXACT_TEXT_OIDS: ReadonlySet<number> = new Set([
  types.builtins.DATE,
  types.builtins.TIMESTAMP,
  types.builtins.INTERVAL,
]);

const DATE_ARRAY_OID = 1182;
const TIMESTAMP_ARRAY_OID = 1115;
const INTERVAL_ARRAY_OID = 1187;
const EXACT_TEXT_ARRAY_OIDS: ReadonlySet<number> = new Set([
  DATE_ARRAY_OID,
  TIMESTAMP_ARRAY_OID,
  INTERVAL_ARRAY_OID,
]);

// pg's list of type ids leaves out the array types it can parse.
const TEXT_ARRAY_OID = 1009;
const parserFor = (oid: number) => types.getTypeParser(oid);
const parseTextArray = parserFor(TEXT_ARRAY_OID);

const asText = (value: string): string => value;

export const exactTypes: CustomTypesConfig = {
  getTypeParser: (oid, format) => {
    if (EXACT_TEXT_OIDS.has(oid)) {
      return asText;
    }
    return EXACT_TEXT_ARRAY_OIDS.has(oid)
      ? parseTextArray
      : types.getTypeParser(oid, format);
  },
};
