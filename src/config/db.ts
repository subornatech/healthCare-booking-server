import mongoose from "mongoose";

import { logger } from "../shared/logger.js";
import env from "./env.js";

const log = logger.child("db");

/** Target MongoDB database shared by Mongoose and Better Auth. */
export const DATABASE_NAME = env.DATABASE_NAME;

/**
 * Ensure the connection string specifies the target database name without
 * logging or altering credentials.
 */
function buildMongoUri(rawUri: string, dbName: string): string {
  try {
    const parsed = new URL(rawUri);
    parsed.pathname = `/${encodeURIComponent(dbName)}`;
    return parsed.toString();
  } catch {
    return rawUri;
  }
}

const MONGO_URI = buildMongoUri(env.DATABASE_URL, DATABASE_NAME);

/**
 * Single shared MongoClient instance (from Mongoose's bundled driver) used by
 * both Express/Mongoose models and Better Auth's MongoDB adapter so only one
 * connection pool is opened.
 */
export const mongoClient = new mongoose.mongo.MongoClient(MONGO_URI);

export const mongoDb = mongoClient.db(DATABASE_NAME);

let connectPromise: Promise<void> | null = null;
let listenersBound = false;
let hasConnected = false;

/**
 * In-flight background database operations started by Better Auth's MongoDB
 * adapter (such as fire-and-forget `createIndex()` calls). Tracking them lets
 * `closeDB()` wait for real completion instead of closing the pool mid-flight
 * or relying on an arbitrary `setTimeout()`.
 */
const pendingDbOps = new Set<Promise<unknown>>();

export function trackDbOperation<T>(operation: Promise<T>): Promise<T> {
  pendingDbOps.add(operation);
  const cleanup = () => {
    pendingDbOps.delete(operation);
  };
  operation.then(cleanup, cleanup);
  return operation;
}

export async function waitForPendingDbOperations(): Promise<void> {
  while (pendingDbOps.size > 0) {
    await Promise.allSettled([...pendingDbOps]);
  }
}

/**
 * Wrap a MongoDB Db handle so `collection(...).createIndex(...)` calls are
 * registered with `trackDbOperation()` without changing driver behavior.
 */
export function createTrackedMongoDb<TDb extends typeof mongoDb>(db: TDb): TDb {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "collection") {
        return (...args: [name: string, options?: Parameters<typeof mongoDb.collection>[1]]) => {
          const collection = target.collection(...args);
          return new Proxy(collection, {
            get(colTarget, colProp, colReceiver) {
              if (colProp === "createIndex") {
                return (...indexArgs: Parameters<typeof collection.createIndex>) =>
                  trackDbOperation(colTarget.createIndex(...indexArgs));
              }
              const value = Reflect.get(colTarget, colProp, colReceiver);
              return typeof value === "function" ? value.bind(colTarget) : value;
            },
          });
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function bindConnectionListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on("error", (error: unknown) => {
    log.error("MongoDB connection error", {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  mongoose.connection.on("disconnected", () => {
    log.warn("MongoDB disconnected", { database: DATABASE_NAME });
  });
}

/** Verify connectivity to the target database with a ping command. */
export async function pingDB(): Promise<void> {
  await mongoDb.command({ ping: 1 });
}

const connectDB = async (): Promise<void> => {
  bindConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    await pingDB();
    return;
  }

  if (connectPromise) {
    await connectPromise;
    return;
  }

  connectPromise = (async () => {
    try {
      await mongoClient.connect();
      hasConnected = true;
      await pingDB();

      if (mongoose.connection.readyState === 0) {
        mongoose.connection.setClient(mongoClient);
      }

      log.info("MongoDB connected and ping succeeded", {
        database: DATABASE_NAME,
      });
    } catch (error) {
      connectPromise = null;
      hasConnected = false;
      log.error("MongoDB connection failed", {
        database: DATABASE_NAME,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  })();

  await connectPromise;
};

/**
 * Gracefully drain tracked Better Auth index operations, then close both
 * Mongoose and the shared MongoClient.
 */
export async function closeDB(): Promise<void> {
  const shouldDrainPendingOps = hasConnected;
  hasConnected = false;
  connectPromise = null;

  try {
    if (shouldDrainPendingOps && pendingDbOps.size > 0) {
      log.info("Waiting for pending MongoDB background operations", {
        count: pendingDbOps.size,
      });
      await waitForPendingDbOperations();
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    } else {
      await mongoClient.close();
    }
    log.info("MongoDB connection closed gracefully", {
      database: DATABASE_NAME,
    });
  } catch (error) {
    log.error("Error while closing MongoDB connection", {
      database: DATABASE_NAME,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export default connectDB;
