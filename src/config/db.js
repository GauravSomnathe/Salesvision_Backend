import mongoose from "mongoose";

export const dbState = {
  connected: false,
  mode: "memory",
};

export async function connectDB() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/salesvision";
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000,
    });
    dbState.connected = true;
    dbState.mode = "mongodb";
    console.log(`[DB] Connected to MongoDB at ${uri}`);
  } catch (err) {
    dbState.connected = false;
    dbState.mode = "memory";
    console.warn(
      `[DB] MongoDB unavailable (${err.message}). Running with seeded in-memory store so the app works immediately.`
    );
  }
}
