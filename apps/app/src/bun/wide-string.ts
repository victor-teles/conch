// Windows' "W" functions take null-terminated UTF-16.
export const wideString = (text: string): Buffer =>
  Buffer.from(`${text}\0`, "utf16le");

export const readWideString = (bytes: Uint8Array): string => {
  const [text = ""] = Buffer.from(bytes).toString("utf16le").split("\0", 1);
  return text;
};
