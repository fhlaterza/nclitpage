import mongoose from "mongoose";
import type { Environment } from "./nfse-gateway";

type Transmission = {
  environment: Environment;
  issueId: string;
  dpsId: string;
  customer: string;
  reference: string;
  request: { dpsXmlGZipB64: string };
};

type Log = Transmission & {
  startedAt: Date;
  completedAt?: Date;
  status: "started" | "response" | "transport_error";
  httpStatus?: number;
  response?: string;
  transportError?: { code: string; message: string };
};

export async function logTransmission<Response extends { status: number; responseBody: string }>(
  transmission: Transmission,
  send: () => Promise<Response>,
) {
  const logs = mongoose.connection.db!.collection<Log>("nfseTransmissionLogs");
  const { insertedId } = await logs.insertOne({ ...transmission, startedAt: new Date(), status: "started" });

  let result: Response;
  try {
    result = await send();
  } catch (error) {
    const failure = error as NodeJS.ErrnoException;
    await logs.updateOne({ _id: insertedId }, { $set: {
      completedAt: new Date(),
      status: "transport_error",
      transportError: {
        code: failure.code ?? failure.name ?? "Error",
        message: String(failure.message ?? "Falha de transporte.").slice(0, 1500),
      },
    } });
    throw error;
  }

  await logs.updateOne({ _id: insertedId }, { $set: {
    completedAt: new Date(),
    status: "response",
    httpStatus: result.status,
    response: result.responseBody,
  } });
  return result;
}
