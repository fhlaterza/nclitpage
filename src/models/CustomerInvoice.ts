import mongoose from "mongoose";

const schema = new mongoose.Schema({
  issuer: { type: String, required: true },
  key: { type: String, required: true },
  xml: { type: String, required: true },
}, { timestamps: true });
schema.index({ issuer: 1, key: 1 }, { unique: true });

export default (mongoose.models.CustomerInvoice as mongoose.Model<mongoose.InferSchemaType<typeof schema>>) ||
  mongoose.model("CustomerInvoice", schema);
