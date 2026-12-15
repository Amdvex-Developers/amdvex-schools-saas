import { spawn } from "node:child_process";
import path from "node:path";

const rootDir = process.cwd();
const gatewayDir = path.join(rootDir, "whatsapp-gateway");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

let shuttingDown = false;
let nextProc = null;
let gwProc = null;

function startGateway() {
  if (shuttingDown) return;
  gwProc = spawn(process.execPath, ["server.js"], {
    cwd: gatewayDir,
    stdio: "inherit",
    env: process.env,
  });
  gwProc.on("exit", (code) => {
    if (!shuttingDown) {
      console.warn(`[dev:all] whatsapp-gateway exited (${code}); restarting in 2s...`);
      setTimeout(startGateway, 2000);
    }
  });
}

function startNext() {
  nextProc = spawn(npmCmd, ["run", "dev"], {
    cwd: rootDir,
    stdio: "inherit",
    env: process.env,
    shell: isWin,
  });
  nextProc.on("exit", (code) => {
    if (!shuttingDown) {
      shuttingDown = true;
      gwProc?.kill();
      process.exit(code ?? 0);
    }
  });
}

function shutdown() {
  shuttingDown = true;
  gwProc?.kill();
  nextProc?.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startGateway();
startNext();
