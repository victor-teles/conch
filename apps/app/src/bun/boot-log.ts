import { startLogging } from "./log-file.ts";

// Imported first: an error while the other modules load would otherwise close
// the app without a word.
// oxlint-disable-next-line jest/require-hook
startLogging();
