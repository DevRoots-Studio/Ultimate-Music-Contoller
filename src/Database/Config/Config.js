import { JSONDriver, Database } from "st.db";
import path from "path";
const Config = new Database({
  driver: new JSONDriver(path.resolve("./src/Database/Data/Config.json")),
});
export default Config;
