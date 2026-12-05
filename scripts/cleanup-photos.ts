import mongoose from "mongoose";
import { connect } from "../lib/db";
import { cleanUpPhotos } from "../lib/photos";

async function main() {
  await connect();
  const result = await cleanUpPhotos();
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (result.retryableFailures) process.exitCode = 1;
}
main()
  .catch(() => {
    process.stderr.write("Photo maintenance failed. Check Atlas and Cloudinary configuration.\n");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
