import type { ConnectionParams } from "./types.ts";

import { resolveSshTunnel } from "./ssh-options.ts";
import { parseConnectionTls } from "./tls-options.ts";

export {
  assertIdentityFile,
  parseSshOptions,
  parseSshTunnel,
  resolveSshTunnel,
  SSH_TUNNEL_TYPES,
  SshHostSchema,
  SshTunnelOptionsSchema,
} from "./ssh-options.ts";

export const parseConnectionOptions = async (
  params: ConnectionParams
): Promise<ConnectionParams> => {
  const withTls = parseConnectionTls(params);
  return {
    ...withTls,
    ssh: await resolveSshTunnel(withTls),
    tlsServerName: null,
  };
};
