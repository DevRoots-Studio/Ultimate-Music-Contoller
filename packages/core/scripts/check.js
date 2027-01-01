/** Reads the database and reports what doesn't fit together. It changes nothing. */
import { Core } from "../src/Core.js";

const core = new Core();
await core.db.initialize(core.database);
const { ok, issues } = core.system.validate();
console.log(ok ? "No problems found." : JSON.stringify(issues, null, 2));
core.db.close();
process.exitCode = ok ? 0 : 1;
