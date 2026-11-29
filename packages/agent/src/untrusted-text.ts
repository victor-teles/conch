const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;
const SPACES = /\s+/g;
const LINE_BREAK = /\r\n?|\n/;

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export const singleLine = (text: string, max: number): string =>
  clip(text.replaceAll(INVISIBLE, " ").replaceAll(SPACES, " ").trim(), max);

export const plainLines = (text: string, max: number): string =>
  clip(
    text
      .split(LINE_BREAK)
      .map((line) => singleLine(line, max))
      .filter((line) => line.length > 0)
      .join("\n"),
    max
  );
