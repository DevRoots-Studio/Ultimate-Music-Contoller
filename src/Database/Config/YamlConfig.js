import { YAMLDriver, Database } from "st.db";
import path from "path";
const YamlConfig = new Database({
  driver: new YAMLDriver(path.resolve("./Config.yaml")),
});
export default YamlConfig;
