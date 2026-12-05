import mongoose from "mongoose";

const cache = globalThis as typeof globalThis & { fieldworkConnection?: Promise<typeof mongoose> };
export function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MongoDB is not configured.");
  if (!cache.fieldworkConnection) {
    cache.fieldworkConnection = mongoose
      .connect(uri, {
        dbName: process.env.MONGODB_DB || "fieldwork",
        maxPoolSize: 8,
        minPoolSize: 0,
        maxIdleTimeMS: 60_000,
        serverSelectionTimeoutMS: 6_000,
        bufferCommands: false,
        autoIndex: false,
        autoCreate: false,
      })
      .catch((error) => {
        delete cache.fieldworkConnection;
        throw error;
      });
  }
  return cache.fieldworkConnection;
}
