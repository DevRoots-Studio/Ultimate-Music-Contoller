import path from "node:path";
import { bootstrapSecurityEnvironment } from "../../src/shared/security/KeyringProvider.js";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import { ApiCryptoService } from "../../src/api/src/modules/auth/api-crypto.service.ts";
import { ServiceAccountRepository } from "../../src/api/src/modules/auth/service-account.repository.ts";
import type { Permission, SystemRole } from "../../src/api/src/common/guards/access-control.service.ts";

type BootstrapOptions = {
  id: string;
  name: string;
  role: SystemRole;
  permissions: Permission[];
  createdByUserId: string | null;
};

function printUsageAndExit(): never {
  console.error(`Usage: npm run setup:service-account -- [options]

Options:
  --id <value>              Service account ID (default: dashboard-local-admin)
  --name <value>            Display name (default: Dashboard Local Admin)
  --role <owner|admin|viewer>
                            Service account role (default: owner)
  --permissions <csv>       Explicit permission list, comma separated
  --created-by-user-id <id> Optional creator Discord user ID

Behavior:
  Creates the service account if missing.
  If the account already exists, updates its metadata and rotates its secret.`);
  process.exit(1);
}

function parseArguments(argv: string[]): BootstrapOptions {
  const args = [...argv];
  const options: BootstrapOptions = {
    id: "dashboard-local-admin",
    name: "Dashboard Local Admin",
    role: "owner",
    permissions: [],
    createdByUserId: null,
  };

  while (args.length > 0) {
    const flag = args.shift();
    if (!flag) {
      break;
    }

    if (flag === "--help" || flag === "-h") {
      printUsageAndExit();
    }

    const value = args.shift();
    if (!value) {
      console.error(`Missing value for ${flag}`);
      printUsageAndExit();
    }

    switch (flag) {
      case "--id":
        options.id = value.trim();
        break;
      case "--name":
        options.name = value.trim();
        break;
      case "--role":
        if (value !== "owner" && value !== "admin" && value !== "viewer") {
          console.error(`Invalid role: ${value}`);
          printUsageAndExit();
        }
        options.role = value;
        break;
      case "--permissions":
        options.permissions = value
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean) as Permission[];
        break;
      case "--created-by-user-id":
        options.createdByUserId = value.trim() || null;
        break;
      default:
        console.error(`Unknown option: ${flag}`);
        printUsageAndExit();
    }
  }

  if (!options.id || !/^[a-zA-Z0-9:_-]{3,64}$/.test(options.id)) {
    console.error("The service account ID must match /^[a-zA-Z0-9:_-]{3,64}$/.");
    process.exit(1);
  }

  if (!options.name) {
    console.error("The service account name is required.");
    process.exit(1);
  }

  return options;
}

async function initializeDatabase() {
  const dbName = process.env.API_DB_NAME
    || (process.env.SQLITE_DB_PATH
      ? path.basename(process.env.SQLITE_DB_PATH)
      : process.env.SQLITE_DB_NAME || "main.db");

  await SQLiteService.initialize(dbName);
}

async function main() {
  bootstrapSecurityEnvironment();
  const options = parseArguments(process.argv.slice(2));
  const cryptoService = new ApiCryptoService();
  const repository = new ServiceAccountRepository();

  try {
    await initializeDatabase();

    const existing = repository.findById(options.id);
    const secret = cryptoService.createRandomToken(32);
    const payload = cryptoService.buildServiceSecretPayload(secret);

    let account;
    let action: "created" | "rotated";

    if (existing) {
      repository.update({
        id: options.id,
        name: options.name,
        role: options.role,
        status: "active",
        permissions: options.permissions,
      });
      account = repository.rotateSecret({
        id: options.id,
        payload,
      });
      action = "rotated";
    } else {
      account = repository.create({
        id: options.id,
        name: options.name,
        role: options.role,
        status: "active",
        permissions: options.permissions,
        createdByUserId: options.createdByUserId,
        payload,
      });
      action = "created";
    }

    console.log(
      JSON.stringify(
        {
          action,
          account,
          clientId: options.id,
          secret,
        },
        null,
        2,
      ),
    );
  } finally {
    SQLiteService.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
