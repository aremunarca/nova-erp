import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const [, , command, ...extraArgs] = process.argv;

if (command !== "dev" && command !== "start") {
  console.error("Uso: node scripts/run-next.mjs <dev|start> [args...]");
  process.exit(1);
}

const hasCliPort = extraArgs.some(
  (arg) => arg === "-p" || arg === "--port" || arg.startsWith("--port="),
);

if (!process.env.PORT) {
  for (const file of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), file);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

const args = [command];

if (!hasCliPort && process.env.PORT) {
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`PORT inválido: "${process.env.PORT}". Debe ser un entero entre 1 y 65535.`);
    process.exit(1);
  }
  args.push("-p", String(port));
}

args.push(...extraArgs);

const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
