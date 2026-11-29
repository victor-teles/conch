import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { DatabaseConnection, DatabaseType } from "@/lib/connections";

import { DEFAULT_PORTS } from "@/lib/connections";

import { ConnectionForm } from "./index";

const SERVERLESS = new Set<DatabaseType>(["duckdb", "sqlite"]);
const PASSWORDLESS = new Set<DatabaseType>(["duckdb", "sqlite", "redis"]);

const connectionFor = (type: DatabaseType): DatabaseConnection => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  database: type === "duckdb" ? ":memory:" : "app",
  host: SERVERLESS.has(type) ? "" : "localhost",
  id: `test-${type}`,
  lastConnectedAt: null,
  name: `Test ${type}`,
  password: "",
  pinned: false,
  port: DEFAULT_PORTS[type],
  type,
  username: PASSWORDLESS.has(type) ? "" : "user",
});

const mockTestConnection = vi.fn();
const mockPickCaCertificate = vi.fn<() => Promise<string | null>>();
const mockPickSshIdentityFile = vi.fn<() => Promise<string | null>>();
const mockSaveConnection = vi.fn<(c: DatabaseConnection) => Promise<void>>();
const mockUpdateConnection = vi.fn<(c: DatabaseConnection) => Promise<void>>();

vi.mock(import("@/lib/ipc"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    pickCaCertificate: () => mockPickCaCertificate(),
    pickSshIdentityFile: () => mockPickSshIdentityFile(),
    testConnection: (params: unknown) => mockTestConnection(params),
  };
});

vi.mock(import("@/lib/connections"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    saveConnection: (c: DatabaseConnection) => mockSaveConnection(c),
    updateConnection: (c: DatabaseConnection) => mockUpdateConnection(c),
  };
});

describe("connectionForm engine variants", () => {
  it("hides server fields for DuckDB", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("duckdb")} />
    );

    expect(screen.getByLabelText("Host").query()).toBeNull();
    expect(screen.getByLabelText("Port").query()).toBeNull();
    expect(screen.getByLabelText("Username").query()).toBeNull();
    expect(screen.getByLabelText("Password").query()).toBeNull();
  });

  it("shows a File path field with a :memory: placeholder for DuckDB", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("duckdb")} />
    );

    const db = screen.getByLabelText("File path").element() as HTMLInputElement;
    expect(db.placeholder).toContain(":memory:");
  });

  it("renders MSSQL form with host/port/username/password and sa placeholder", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("mssql")} />
    );

    expect(screen.getByLabelText("Host")).toBeInTheDocument();
    const port = screen.getByLabelText("Port").element() as HTMLInputElement;
    expect(port.value).toBe("1433");

    const username = screen
      .getByLabelText("Username")
      .element() as HTMLInputElement;
    expect(username.placeholder).toBe("sa");
  });

  it("renders trust-server-certificate checkbox defaulted on for MSSQL", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("mssql")} />
    );
    const checkbox = screen
      .getByLabelText("Trust server certificate")
      .element() as HTMLInputElement;
    expect(checkbox).toBeInTheDocument();
    expect(checkbox.checked).toBeTruthy();
  });

  it("hides trust-server-certificate checkbox for non-MSSQL engines", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );
    expect(
      screen.getByLabelText("Trust server certificate").query()
    ).toBeNull();
  });

  it("preserves trust-server-certificate=false from a saved connection", () => {
    const conn: DatabaseConnection = {
      ...connectionFor("mssql"),
      trustServerCertificate: false,
    };
    const screen = render(<ConnectionForm connection={conn} />);
    const checkbox = screen
      .getByLabelText("Trust server certificate")
      .element() as HTMLInputElement;
    expect(checkbox.checked).toBeFalsy();
  });

  it("renders ClickHouse form with host/port/username/password and port 8123", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("clickhouse")} />
    );

    expect(screen.getByLabelText("Host")).toBeInTheDocument();
    const port = screen.getByLabelText("Port").element() as HTMLInputElement;
    expect(port.value).toBe("8123");

    const username = screen
      .getByLabelText("Username")
      .element() as HTMLInputElement;
    expect(username.placeholder).toBe("default");
  });
});

describe("connectionForm inline validation", () => {
  it("shows an inline alert when Test connection is clicked with an empty name", async () => {
    const screen = render(<ConnectionForm />);

    await screen.getByRole("button", { name: "Test connection" }).click();

    const alert = screen.getByRole("alert");
    await expect.element(alert).toBeInTheDocument();
    expect(alert.element().textContent).toContain(
      "Connection name is required"
    );
  });

  it("clears the inline alert once the user edits a field", async () => {
    const screen = render(<ConnectionForm />);

    await screen.getByRole("button", { name: "Test connection" }).click();
    await expect.element(screen.getByRole("alert")).toBeInTheDocument();

    await screen.getByLabelText("Connection name").fill("Local");
    expect(screen.getByRole("alert").query()).toBeNull();
  });
});

describe("connectionForm test-connection flow", () => {
  beforeEach(() => {
    mockTestConnection.mockReset();
  });

  it("shows a success pill when the test resolves successfully", async () => {
    mockTestConnection.mockResolvedValueOnce({
      latencyMs: 12,
      message: "ok",
      success: true,
    });
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );

    await screen.getByRole("button", { name: "Test connection" }).click();

    await expect
      .element(screen.getByRole("status"))
      .toHaveTextContent("Connected");
    await expect.element(screen.getByText("12 ms")).toBeVisible();
    expect(mockTestConnection).toHaveBeenCalledOnce();
  });

  it("shows an error pill when the test resolves with success=false", async () => {
    mockTestConnection.mockResolvedValueOnce({
      message: "auth failed",
      success: false,
    });
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );

    await screen.getByRole("button", { name: "Test connection" }).click();

    await expect.element(screen.getByText("auth failed")).toBeInTheDocument();
  });

  it("shows an error pill when the test rejects", async () => {
    mockTestConnection.mockRejectedValueOnce(new Error("network down"));
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );

    await screen.getByRole("button", { name: "Test connection" }).click();

    await expect.element(screen.getByText("network down")).toBeInTheDocument();
  });
});

describe("connectionForm submit flow", () => {
  beforeEach(() => {
    mockSaveConnection.mockReset();
    mockUpdateConnection.mockReset();
  });

  it("calls saveConnection + onSuccess when submitting a new connection", async () => {
    const onSuccess = vi.fn();
    const screen = render(<ConnectionForm onSuccess={onSuccess} />);

    await screen.getByLabelText("Connection name").fill("Local PG");
    await screen.getByRole("textbox", { name: "Database" }).fill("app");
    await screen.getByRole("button", { name: "Save connection" }).click();

    await vi.waitFor(() => {
      expect(mockSaveConnection).toHaveBeenCalledOnce();
      expect(onSuccess).toHaveBeenCalledOnce();
    });
    const saved = mockSaveConnection.mock.calls[0]?.[0] as DatabaseConnection;
    expect(saved.name).toBe("Local PG");
    expect(saved.database).toBe("app");
    expect(saved.type).toBe("postgresql");
  });

  it("calls updateConnection + onSuccess when editing an existing connection", async () => {
    const onSuccess = vi.fn();
    const screen = render(
      <ConnectionForm
        connection={connectionFor("postgresql")}
        onSuccess={onSuccess}
      />
    );

    await screen.getByRole("button", { name: "Update connection" }).click();

    await vi.waitFor(() => {
      expect(mockUpdateConnection).toHaveBeenCalledOnce();
      expect(onSuccess).toHaveBeenCalledOnce();
    });
    const updated = mockUpdateConnection.mock
      .calls[0]?.[0] as DatabaseConnection;
    expect(updated.id).toBe("test-postgresql");
    expect(updated.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("connectionForm appearance section", () => {
  it(
    "selects an emoji from the picker and clears it",
    { timeout: 30_000 },
    async () => {
      const screen = render(
        <ConnectionForm connection={connectionFor("postgresql")} />
      );

      await screen.getByRole("button", { name: "Appearance" }).click();
      const trigger = screen.getByRole("button", { name: "Choose emoji" });
      await trigger.click();

      await screen.getByRole("button", { name: "Select 🦆" }).click();

      await expect.element(trigger).toHaveTextContent("🦆");

      await trigger.click();
      await screen.getByRole("button", { name: "Clear" }).click();

      expect(trigger.element().textContent?.trim()).toBe("🐘");
    }
  );

  it("selects a color swatch and toggles back to none", async () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );

    await screen.getByRole("button", { name: "Appearance" }).click();

    const honey = screen.getByRole("button", { name: "honey" });
    await honey.click();
    expect(honey.element().getAttribute("aria-pressed")).toBe("true");

    const none = screen.getByRole("button", { name: "No color" });
    await none.click();
    expect(none.element().getAttribute("aria-pressed")).toBe("true");
    expect(honey.element().getAttribute("aria-pressed")).toBe("false");
  });
});

describe("connectionForm AI context section", () => {
  it("auto-enables PII redaction when env switches to prod", async () => {
    const screen = render(<ConnectionForm />);

    await screen.getByRole("button", { name: "AI context" }).click();
    expect(screen.getByLabelText("Custom patterns").query()).toBeNull();

    await screen.getByLabelText("Environment").click();
    await screen.getByRole("option", { name: "Prod" }).click();

    await expect
      .element(screen.getByLabelText("Custom patterns"))
      .toBeInTheDocument();
  });

  it("renders the patterns textarea when piiRedaction is saved as true", () => {
    const conn: DatabaseConnection = {
      ...connectionFor("postgresql"),
      customPiiPatterns: ["customer_\\d+"],
      piiRedaction: true,
    };
    const screen = render(<ConnectionForm connection={conn} />);

    const textarea = screen
      .getByLabelText("Custom patterns")
      .element() as HTMLTextAreaElement;
    expect(textarea.value).toBe("customer_\\d+");
  });
});

const valuesBox = (screen: ReturnType<typeof render>) =>
  screen.getByLabelText(
    "Send the values of category columns (such as status or plan)"
  );

describe("connectionForm notes and value hints", () => {
  beforeEach(() => {
    mockSaveConnection.mockReset();
  });

  it("saves the notes for the AI", async () => {
    const screen = render(<ConnectionForm />);
    await screen.getByLabelText("Connection name").fill("Shop");
    await screen.getByRole("textbox", { name: "Database" }).fill("app");
    await screen.getByRole("button", { name: "AI context" }).click();
    await screen
      .getByLabelText("Notes for the AI")
      .fill("revenue = paid orders, refunds excluded");
    await screen.getByRole("button", { name: "Save connection" }).click();

    await vi.waitFor(() => {
      expect(mockSaveConnection).toHaveBeenCalledOnce();
    });
    const saved = mockSaveConnection.mock.calls[0]?.[0] as DatabaseConnection;
    expect(saved.aiNotes).toBe("revenue = paid orders, refunds excluded");
  });

  it("opens the section when notes are saved", async () => {
    const screen = render(
      <ConnectionForm
        connection={{ ...connectionFor("postgresql"), aiNotes: "a = b" }}
      />
    );
    await expect
      .element(screen.getByLabelText("Notes for the AI"))
      .toHaveValue("a = b");
  });

  it("sends value hints by default outside prod", async () => {
    const screen = render(<ConnectionForm />);
    await screen.getByRole("button", { name: "AI context" }).click();
    await expect.element(valuesBox(screen)).toBeChecked();
  });

  it("turns value hints off by default for prod", async () => {
    const screen = render(<ConnectionForm />);
    await screen.getByRole("button", { name: "AI context" }).click();
    await screen.getByLabelText("Environment").click();
    await screen.getByRole("option", { name: "Prod" }).click();

    await expect.element(valuesBox(screen)).not.toBeChecked();
    await expect
      .element(screen.getByText("Off by default for production connections."))
      .toBeInTheDocument();
  });

  it("keeps a prod connection's explicit opt-in", async () => {
    const screen = render(
      <ConnectionForm
        connection={{
          ...connectionFor("postgresql"),
          environment: "prod",
          valueHints: true,
        }}
      />
    );
    await screen.getByRole("button", { name: "AI context" }).click();
    await expect.element(valuesBox(screen)).toBeChecked();
  });

  it("saves a prod connection without value hints unless they are turned on", async () => {
    const screen = render(<ConnectionForm />);
    await screen.getByLabelText("Connection name").fill("Prod");
    await screen.getByRole("textbox", { name: "Database" }).fill("app");
    await screen.getByLabelText("Environment").click();
    await screen.getByRole("option", { name: "Prod" }).click();
    await screen.getByRole("button", { name: "Save connection" }).click();

    await vi.waitFor(() => {
      expect(mockSaveConnection).toHaveBeenCalledOnce();
    });
    const saved = mockSaveConnection.mock.calls[0]?.[0] as DatabaseConnection;
    expect(saved.valueHints).toBeUndefined();
    expect(saved.environment).toBe("prod");
  });
});

const pasteInto = (element: Element, text: string) => {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", text);
  element.dispatchEvent(
    new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData,
    })
  );
};

const inputValue = (element: Element): string =>
  (element as HTMLInputElement).value;

describe("connectionForm TLS", () => {
  beforeEach(() => {
    mockSaveConnection.mockReset();
    mockUpdateConnection.mockReset();
    mockPickCaCertificate.mockReset();
  });

  it("follows the host with its default mode until the user picks one", async () => {
    const screen = render(<ConnectionForm />);
    const host = screen.getByLabelText("Host");
    const off = screen.getByRole("radio", { name: "Off" });
    const require = screen.getByRole("radio", { name: "Require" });

    await expect.element(off).toHaveAttribute("aria-checked", "true");
    await host.fill("db.example.com");
    await expect.element(require).toHaveAttribute("aria-checked", "true");
    await expect
      .element(
        screen.getByText(
          "Encrypt the connection. The certificate is not checked."
        )
      )
      .toBeVisible();

    await off.click();
    await host.fill("db2.example.com");
    await expect.element(off).toHaveAttribute("aria-checked", "true");
  });

  it("fills the form from a pasted connection URL", async () => {
    const screen = render(<ConnectionForm />);
    const host = screen.getByLabelText("Host");

    pasteInto(
      host.element(),
      "postgres://u:p%40ss@db.example.com:6543/app?sslmode=require"
    );

    await expect.element(host).toHaveValue("db.example.com");
    expect(inputValue(screen.getByLabelText("Port").element())).toBe("6543");
    expect(
      inputValue(screen.getByRole("textbox", { name: "Database" }).element())
    ).toBe("app");
    expect(inputValue(screen.getByLabelText("Username").element())).toBe("u");
    expect(inputValue(screen.getByLabelText("Password").element())).toBe(
      "p@ss"
    );
    expect(inputValue(screen.getByLabelText("Connection name").element())).toBe(
      "app"
    );
    await expect
      .element(screen.getByRole("radio", { name: "Require" }))
      .toHaveAttribute("aria-checked", "true");
  });

  it("pastes plain text into Host as usual", () => {
    const screen = render(<ConnectionForm />);
    const host = screen.getByLabelText("Host");

    pasteInto(host.element(), "db.example.com");

    expect(inputValue(screen.getByLabelText("Port").element())).toBe("5432");
    expect(inputValue(screen.getByLabelText("Connection name").element())).toBe(
      ""
    );
  });

  it("hides Port and Off when MongoDB uses an SRV record", async () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("mongodb")} />
    );
    await expect.element(screen.getByLabelText("Port")).toBeInTheDocument();

    await screen.getByText("SRV record (Atlas)").click();

    expect(screen.getByLabelText("Port").query()).toBeNull();
    expect(screen.getByRole("radio", { name: "Off" }).query()).toBeNull();
    await expect
      .element(screen.getByRole("radio", { name: "Require" }))
      .toHaveAttribute("aria-checked", "true");
  });

  it("shows the CA certificate button for Verify and names the chosen file", async () => {
    mockPickCaCertificate.mockResolvedValueOnce("/Users/me/certs/rds-ca.pem");
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );
    expect(
      screen.getByRole("button", { name: "CA certificate…" }).query()
    ).toBeNull();

    await screen.getByRole("radio", { name: "Verify" }).click();
    await expect.element(screen.getByText("System certificates")).toBeVisible();
    await screen.getByRole("button", { name: "CA certificate…" }).click();

    await expect.element(screen.getByText("rds-ca.pem")).toBeVisible();
  });

  it("shows no TLS control for MSSQL", () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("mssql")} />
    );
    expect(screen.getByRole("radiogroup", { name: "TLS" }).query()).toBeNull();
  });

  it("saves the chosen TLS mode with the connection", async () => {
    mockPickCaCertificate.mockResolvedValueOnce("/certs/ca.pem");
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );

    await screen.getByRole("radio", { name: "Verify" }).click();
    await screen.getByRole("button", { name: "CA certificate…" }).click();
    await expect.element(screen.getByText("ca.pem")).toBeVisible();
    await screen.getByRole("button", { name: "Update connection" }).click();

    await vi.waitFor(() => {
      expect(mockUpdateConnection).toHaveBeenCalledOnce();
    });
    const updated = mockUpdateConnection.mock
      .calls[0]?.[0] as DatabaseConnection;
    expect(updated.tls).toStrictEqual({
      caCertPath: "/certs/ca.pem",
      mode: "verify",
    });
  });

  it("moves ClickHouse to port 8443 when TLS turns on", async () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("clickhouse")} />
    );

    await screen.getByRole("radio", { name: "Require" }).click();
    await expect.element(screen.getByLabelText("Port")).toHaveValue(8443);
    await screen.getByRole("radio", { name: "Off" }).click();
    await expect.element(screen.getByLabelText("Port")).toHaveValue(8123);
  });
});

const sshToggle = (screen: ReturnType<typeof render>) =>
  screen.getByRole("button", { name: "SSH tunnel" });

describe("connectionForm SSH tunnel", () => {
  beforeEach(() => {
    mockSaveConnection.mockReset();
    mockUpdateConnection.mockReset();
    mockPickSshIdentityFile.mockReset();
  });

  it("stays closed for a connection without a tunnel", async () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );
    await expect.element(sshToggle(screen)).toBeInTheDocument();
    expect(
      screen.getByLabelText("SSH host", { exact: true }).query()
    ).toBeNull();
  });

  it("opens with the saved tunnel of a connection", async () => {
    const screen = render(
      <ConnectionForm
        connection={{
          ...connectionFor("postgresql"),
          ssh: {
            host: "bastion.example.com",
            identityFile: "/Users/me/.ssh/id_ed25519",
            port: 2222,
            user: "ec2-user",
          },
        }}
      />
    );
    await expect
      .element(screen.getByLabelText("SSH host", { exact: true }))
      .toHaveValue("bastion.example.com");
    await expect
      .element(screen.getByLabelText("SSH port", { exact: true }))
      .toHaveValue(2222);
    await expect
      .element(screen.getByLabelText("SSH user", { exact: true }))
      .toHaveValue("ec2-user");
    await expect
      .element(screen.getByLabelText("Identity file", { exact: true }))
      .toHaveValue("/Users/me/.ssh/id_ed25519");
    await expect
      .element(
        screen.getByText(
          "Uses your ssh config, agent and known hosts. Conch does not ask for passwords."
        )
      )
      .toBeVisible();
  });

  it("saves the tunnel with a new connection", async () => {
    mockPickSshIdentityFile.mockResolvedValueOnce("/Users/me/.ssh/id_work");
    const onSuccess = vi.fn();
    const screen = render(<ConnectionForm onSuccess={onSuccess} />);

    await screen.getByLabelText("Connection name").fill("Staging");
    await screen.getByRole("textbox", { name: "Database" }).fill("app");
    await sshToggle(screen).click();
    await screen
      .getByLabelText("SSH host", { exact: true })
      .fill("staging-jump");
    await screen.getByLabelText("SSH user", { exact: true }).fill("deploy");
    await screen.getByRole("button", { name: "Choose…" }).click();
    await expect
      .element(screen.getByLabelText("Identity file", { exact: true }))
      .toHaveValue("/Users/me/.ssh/id_work");
    await screen.getByRole("button", { name: "Save connection" }).click();

    await vi.waitFor(() => {
      expect(mockSaveConnection).toHaveBeenCalledOnce();
    });
    const saved = mockSaveConnection.mock.calls[0]?.[0] as DatabaseConnection;
    expect(saved.ssh).toStrictEqual({
      host: "staging-jump",
      identityFile: "/Users/me/.ssh/id_work",
      port: null,
      user: "deploy",
    });
  });

  it("refuses an SSH port out of range", async () => {
    const screen = render(
      <ConnectionForm connection={connectionFor("postgresql")} />
    );
    await sshToggle(screen).click();
    await screen.getByLabelText("SSH host", { exact: true }).fill("bastion");
    await screen.getByLabelText("SSH port", { exact: true }).fill("70000");
    await screen.getByRole("button", { name: "Update connection" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("SSH port must be between 1 and 65535");
    expect(mockUpdateConnection).not.toHaveBeenCalled();
  });

  it("is hidden for SQLite and for MongoDB SRV", async () => {
    const sqlite = render(
      <ConnectionForm connection={connectionFor("sqlite")} />
    );
    expect(sshToggle(sqlite).query()).toBeNull();
    sqlite.unmount();

    const mongo = render(
      <ConnectionForm connection={connectionFor("mongodb")} />
    );
    await expect.element(sshToggle(mongo)).toBeInTheDocument();
    await mongo.getByText("SRV record (Atlas)").click();
    expect(sshToggle(mongo).query()).toBeNull();
  });
});
