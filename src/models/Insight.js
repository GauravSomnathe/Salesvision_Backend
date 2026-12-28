import mongoose from "mongoose";

const insightSchema = new mongoose.Schema(
  {
    question: { type: String, required: true },
    answer: { type: String, required: true },
    engine: { type: String, default: "flask-ml" },
    highlights: { type: Array, default: [] },
  },
  { timestamps: true }
);

export const Insight = mongoose.model("Insight", insightSchema);
