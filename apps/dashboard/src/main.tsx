import { BrowserRouter } from "react-router";
import { startTheme } from "./lib/theme";
import { start } from "./root";

startTheme();
start((app) => <BrowserRouter>{app}</BrowserRouter>);
