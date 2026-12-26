const PLAIN_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const INTEGER = /^-?(?:0|[1-9]\d*)$/;
const THOUSANDS = /\B(?=(?:\d{3})+$)/g;

// A value as the database holds it: every digit, objects as JSON.
export const exactText = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

// False for text that only looks like a number, such as the postcode "02134".
export const isPlainNumber = (text: string): boolean => PLAIN_NUMBER.test(text);

export const isPlainInteger = (text: string): boolean => INTEGER.test(text);

// Groups by moving text, because a JavaScript number rounds past 15 digits.
export const groupDigits = (text: string): string => {
  const [whole = "", fraction] = text.split(".");
  const grouped = whole.replace(THOUSANDS, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
};
