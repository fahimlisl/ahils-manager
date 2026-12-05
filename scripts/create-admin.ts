import { hash } from "bcryptjs";
import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { connect } from "../lib/db";
import { Admin, models } from "../lib/models";
import { adminInput } from "../lib/validation";

async function prompt() {
  if (!process.stdin.isTTY)
    throw new Error(
      "Use an interactive terminal or set ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD in the process environment.",
    );
  const display = createInterface({ input: process.stdin, output: process.stdout });
  let name: string, email: string, phone: string;
  try {
    name = await display.question("Administrator name: ");
    email = await display.question("Email: ");
    phone = await display.question("Phone: ");
  } finally {
    display.close();
  }
  process.stdout.write("Password (hidden, minimum 14 characters): ");
  const silent = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const hidden = createInterface({ input: process.stdin, output: silent, terminal: true });
  try {
    return { name, email, phone, password: await hidden.question("") };
  } finally {
    hidden.close();
    process.stdout.write("\n");
  }
}
async function main() {
  const input = adminInput.parse(
    process.env.ADMIN_PASSWORD
      ? {
          name: process.env.ADMIN_NAME,
          email: process.env.ADMIN_EMAIL,
          phone: process.env.ADMIN_PHONE,
          password: process.env.ADMIN_PASSWORD,
        }
      : await prompt(),
  );
  await connect();
  for (const model of models) await model.createIndexes();
  if (await Admin.exists({ singleton: "owner" }))
    throw new Error("The single administrator already exists. No changes were made.");
  const { password, ...profile } = input;
  await Admin.create({ ...profile, singleton: "owner", passwordHash: await hash(password, 12) });
  process.stdout.write("Administrator created and indexes initialized.\n");
}
main()
  .catch((error) => {
    process.stderr.write(
      `${error?.issues?.[0]?.message ?? (error?.code === 11000 ? "An administrator already exists." : error instanceof Error && error.name === "Error" ? error.message : "Administrator setup failed. Check your Atlas access.")}\n`,
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
