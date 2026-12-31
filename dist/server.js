import app from "./app.js";
import connectDB, { closeDB } from "./config/db.js";
import env from "./config/env.js";
import { logger } from "./shared/logger.js";
const log = logger.child("server");
let server = null;
let isShuttingDown = false;
const shutdown = async (signal) => {
    if (isShuttingDown)
        return;
    isShuttingDown = true;
    log.info("Shutdown signal received", { signal });
    const forceExitTimer = setTimeout(() => {
        log.error("Forced shutdown after timeout");
        process.exit(1);
    }, 10_000);
    forceExitTimer.unref();
    try {
        if (server) {
            await new Promise((resolve, reject) => {
                server.close((error) => {
                    if (error)
                        reject(error);
                    else
                        resolve();
                });
            });
            server = null;
        }
        await closeDB();
        clearTimeout(forceExitTimer);
        log.info("Server shut down cleanly");
        process.exit(0);
    }
    catch (error) {
        clearTimeout(forceExitTimer);
        log.error("Graceful shutdown failed", {
            error: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
    }
};
const startServer = async () => {
    try {
        await connectDB();
        server = app.listen(env.PORT, () => {
            log.info("CareSync API server listening", {
                port: env.PORT,
                env: env.NODE_ENV,
            });
        });
        process.once("SIGINT", () => {
            void shutdown("SIGINT");
        });
        process.once("SIGTERM", () => {
            void shutdown("SIGTERM");
        });
    }
    catch (error) {
        log.error("Application startup failed", {
            error: error instanceof Error ? error.message : String(error),
        });
        try {
            await closeDB();
        }
        catch {
            // Already logged inside closeDB.
        }
        process.exit(1);
    }
};
void startServer();
//# sourceMappingURL=server.js.map