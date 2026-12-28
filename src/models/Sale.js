import mongoose from "mongoose";

const saleSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, index: true },
    date: { type: Date, required: true, index: true },
    product: { type: String, required: true, trim: true },
    category: { type: String, required: true, index: true, trim: true },
    region: { type: String, required: true, index: true, trim: true },
    channel: { type: String, required: true, default: "Direct", trim: true },
    salesRep: { type: String, required: true, default: "Unassigned", trim: true },
    customer: { type: String, required: true, default: "Customer", trim: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    revenue: { type: Number, required: true, min: 0 },
    cost: { type: Number, required: true, min: 0 },
    profit: { type: Number, required: true },
    status: {
      type: String,
      enum: ["Closed Won", "Processing", "Refunded"],
      default: "Closed Won",
    },
  },
  { timestamps: true }
);

export const Sale = mongoose.model("Sale", saleSchema);
