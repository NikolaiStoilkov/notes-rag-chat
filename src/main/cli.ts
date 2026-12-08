import { runCli } from "../adapters/inbound/cli/cli.js";
import { createContainer } from "./container.js";

runCli(process.argv.slice(2), createContainer()).catch((error: Error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});
