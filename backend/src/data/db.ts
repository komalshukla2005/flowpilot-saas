import mongoose from "mongoose";
import { env } from "../config/env";

export async function connectDatabase(): Promise<typeof mongoose> {
  mongoose.set("strictQuery", true);
  return mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10000,
  });
}
