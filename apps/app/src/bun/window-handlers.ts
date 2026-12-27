import type { RpcSchema } from "@conch/rpc";

import { DbError } from "@conch/core";

export type RequestHandlers = {
  [M in keyof RpcSchema["requests"]]: (
    params: RpcSchema["requests"][M]["params"]
  ) =>
    | RpcSchema["requests"][M]["response"]
    | Promise<RpcSchema["requests"][M]["response"]>;
};

export type LauncherOnlyMethod =
  | "cancelEditorRun"
  | "deleteAction"
  | "deleteMiniApp"
  | "duplicateMiniApp"
  | "discardActionToken"
  | "executeAction"
  | "getEditorTransaction"
  | "getLoginItem"
  | "listActionActivity"
  | "listActions"
  | "listWritePermissions"
  | "openLoginItemSettings"
  | "openTable"
  | "openWelcome"
  | "pauseLauncherHotkey"
  | "pickCaCertificate"
  | "pickSshIdentityFile"
  | "prepareAction"
  | "prepareEditorCommit"
  | "prepareEditorStatement"
  | "prepareMiniAppAction"
  | "prepareRowChanges"
  | "proposeAction"
  | "reviewAction"
  | "runEditorStatement"
  | "saveAction"
  | "setLauncherHotkey"
  | "setLoginItem"
  | "setWriteActionsAllowed"
  | "setThemeSettings"
  | "saveTheme"
  | "deleteTheme"
  | "exportTheme"
  | "importTheme";

// Each of these depends on which window asks, so each window gets its own.
export type WindowMethod =
  | "finishOnboarding"
  | "saveMiniApp"
  | "stageMiniAppAction";

export type CommonHandlers = Omit<
  RequestHandlers,
  LauncherOnlyMethod | WindowMethod
>;

// What setup needs beyond the shared handlers: the connection form's file
// pickers, the hotkey recorder and the login item.
export type WelcomeSetupHandlers = Pick<
  RequestHandlers,
  | "getLoginItem"
  | "openLoginItemSettings"
  | "pauseLauncherHotkey"
  | "pickCaCertificate"
  | "pickSshIdentityFile"
  | "setLauncherHotkey"
  | "setLoginItem"
>;

export const refuseOutsideLauncher = (): never => {
  throw new DbError("LAUNCHER_ONLY", "Actions run in the launcher.");
};

export const refuseOutsideWindow = (): never => {
  throw new DbError(
    "NOT_THIS_WINDOW",
    "Only the app's own window can do that."
  );
};

export const launcherOnlyRefusals = (): Pick<
  RequestHandlers,
  LauncherOnlyMethod
> => ({
  cancelEditorRun: refuseOutsideLauncher,
  deleteAction: refuseOutsideLauncher,
  deleteMiniApp: refuseOutsideLauncher,
  deleteTheme: refuseOutsideLauncher,
  discardActionToken: refuseOutsideLauncher,
  duplicateMiniApp: refuseOutsideLauncher,
  executeAction: refuseOutsideLauncher,
  exportTheme: refuseOutsideLauncher,
  getEditorTransaction: refuseOutsideLauncher,
  getLoginItem: refuseOutsideLauncher,
  importTheme: refuseOutsideLauncher,
  listActionActivity: refuseOutsideLauncher,
  listActions: refuseOutsideLauncher,
  listWritePermissions: refuseOutsideLauncher,
  openLoginItemSettings: refuseOutsideLauncher,
  openTable: refuseOutsideLauncher,
  openWelcome: refuseOutsideLauncher,
  pauseLauncherHotkey: refuseOutsideLauncher,
  pickCaCertificate: refuseOutsideLauncher,
  pickSshIdentityFile: refuseOutsideLauncher,
  prepareAction: refuseOutsideLauncher,
  prepareEditorCommit: refuseOutsideLauncher,
  prepareEditorStatement: refuseOutsideLauncher,
  prepareMiniAppAction: refuseOutsideLauncher,
  prepareRowChanges: refuseOutsideLauncher,
  proposeAction: refuseOutsideLauncher,
  reviewAction: refuseOutsideLauncher,
  runEditorStatement: refuseOutsideLauncher,
  saveAction: refuseOutsideLauncher,
  saveTheme: refuseOutsideLauncher,
  setLauncherHotkey: refuseOutsideLauncher,
  setLoginItem: refuseOutsideLauncher,
  setThemeSettings: refuseOutsideLauncher,
  setWriteActionsAllowed: refuseOutsideLauncher,
});

export type SetupChange = Pick<
  CommonHandlers,
  | "addSampleDatabase"
  | "clearAiKey"
  | "saveAiSettings"
  | "saveConnections"
  | "setActiveConnection"
>;

// The launcher loaded these once; a change made in another window has to
// tell it to read them again.
export const notifyingSetupChanges = (
  common: SetupChange,
  notify: () => void
): SetupChange => {
  const after =
    <P, R>(handler: (params: P) => R | Promise<R>) =>
    async (params: P): Promise<R> => {
      const result = await handler(params);
      notify();
      return result;
    };
  return {
    addSampleDatabase: after(common.addSampleDatabase),
    clearAiKey: after(common.clearAiKey),
    saveAiSettings: after(common.saveAiSettings),
    saveConnections: after(common.saveConnections),
    setActiveConnection: after(common.setActiveConnection),
  };
};

// Every launcher-only method the welcome window doesn't set up stays refused.
export const welcomeWindowHandlers = <Common extends object>(
  common: Common,
  setup: WelcomeSetupHandlers,
  finishOnboarding: RequestHandlers["finishOnboarding"]
) => ({
  ...common,
  ...launcherOnlyRefusals(),
  ...setup,
  finishOnboarding,
  saveMiniApp: refuseOutsideWindow,
  stageMiniAppAction: refuseOutsideWindow,
});
