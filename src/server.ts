// Entry point: starts the HTTP server and shuts it down cleanly.
import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db.js";

const server = app.listen(env.PORT, () => {
  console.log(`Dompet API running at http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// Graceful shutdown (Ctrl+C, or `docker stop` sending SIGTERM):
// stop accepting new requests, let in-flight ones finish, then close DB connections.
// Important for a wallet: never kill the process in the middle of a money transfer.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
