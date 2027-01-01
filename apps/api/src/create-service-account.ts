/** Makes a key for a program, for the first one or when nobody can sign in. */
import { parseArgs } from "node:util";
import { Core } from "@umc/core/Core.js";
import { SCOPES, ServiceAccounts } from "./auth/ServiceAccounts.js";
import type { Scope } from "./contract.js";

const { values } = parseArgs({
  options: {
    id: { type: "string" },
    name: { type: "string" },
    scopes: { type: "string", default: "read" },
    renew: { type: "boolean", default: false },
  },
});
const scopes = values.scopes.split(",").map((scope) => scope.trim()) as Scope[];
const wrong = scopes.find((scope) => !SCOPES.includes(scope));

if (!values.id || !/^[\w:-]{3,64}$/.test(values.id) || wrong) {
  if (wrong) console.error(`Unknown scope: ${wrong}`);
  console.error(`Usage: pnpm setup:service-account --id my-program [--name "My program"]
  [--scopes ${SCOPES.join(",")}] [--renew]`);
  process.exit(1);
}

const core = await new Core().open();
try {
  const accounts = new ServiceAccounts(core, { clockSkew: 0 });
  const { account, secret } = values.renew
    ? accounts.rotate(values.id, null)
    : accounts.create({ id: values.id, name: values.name ?? values.id, scopes }, null);
  console.log(`${account.name} (${account.scopes.join(", ")})\n`);
  console.log(`Client ID: ${account.id}\nSecret:    ${secret}\n`);
  console.log("The secret isn't shown again. Keep it like a password.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await core.close();
}
