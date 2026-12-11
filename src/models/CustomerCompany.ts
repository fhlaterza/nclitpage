import mongoose from "mongoose";

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  apiEnabled: Boolean,
  cnpjs: { type: [String], required: true },
});
schema.index({ cnpjs: 1 }, { unique: true });

export default (mongoose.models.CustomerCompany as mongoose.Model<mongoose.InferSchemaType<typeof schema>>) ||
  mongoose.model("CustomerCompany", schema);
