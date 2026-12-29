export interface ClipboardFormatPort {
  // 0 when Windows cannot register the name.
  registerFormat(name: string): number;
  isAvailable(format: number): boolean;
}

// What password managers put next to a secret. Windows documents the first
// three; the last is an older convention some of them still use. A "Can…"
// marker may also say yes, but reading its value is not worth the risk.
export const PRIVATE_WINDOWS_FORMATS = [
  "ExcludeClipboardContentFromMonitorProcessing",
  "CanIncludeInClipboardHistory",
  "CanUploadToCloudClipboard",
  "Clipboard Viewer Ignore",
] as const;

// Lists the privacy markers on the clipboard; null when one of them could not
// be checked, so the caller does not read.
export const createWindowsClipboardFormats = (
  port: ClipboardFormatPort
): (() => string[] | null) => {
  const markers = PRIVATE_WINDOWS_FORMATS.map((name) => ({
    format: port.registerFormat(name),
    name,
  }));
  if (markers.some(({ format }) => format === 0)) {
    return () => null;
  }
  return () =>
    markers
      .filter(({ format }) => port.isAvailable(format))
      .map(({ name }) => name);
};
