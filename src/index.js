import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { connectDB, dbState } from "./config/db.js";
import { initializeSalesStore } from "./services/salesStore.js";
import authRoutes from "./routes/authRoutes.js";
import salesRoutes from "./routes/salesRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true,
    credentials: true,
  })
);
app.use(express.json({ limit: "6mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "SalesVision AI Express API",
    dbMode: dbState.mode,
    dbConnected: dbState.connected,
    flaskUrl: process.env.FLASK_URL || "http://127.0.0.1:5001",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/ai", aiRoutes);

app.use(errorHandler);

async function bootstrap() {
  await connectDB();
  await initializeSalesStore();
  app.listen(PORT, () => {
    console.log(`[API] SalesVision Express server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error("[Fatal]", err);
  process.exit(1);
});
