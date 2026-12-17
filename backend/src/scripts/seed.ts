import bcrypt from "bcryptjs";
import { connectDatabase } from "../data/db";
import { UserModel } from "../data/models/User";

async function seed() {
  await connectDatabase();

  const adminEmail = "admin@flowpilot.dev";
  const demoEmail = "demo@flowpilot.dev";

  const existingAdmin = await UserModel.findOne({ email: adminEmail });
  if (!existingAdmin) {
    await UserModel.create({
      name: "FlowPilot Admin",
      email: adminEmail,
      passwordHash: await bcrypt.hash("Admin@12345", 12),
      role: "admin",
      plan: "business",
      subscriptionStatus: "active",
      billingProvider: "mock",
    });
    console.log(`Seeded admin: ${adminEmail} / Admin@12345`);
  } else {
    console.log(`Admin already exists: ${adminEmail}`);
  }

  const existingDemo = await UserModel.findOne({ email: demoEmail });
  if (!existingDemo) {
    await UserModel.create({
      name: "Demo User",
      email: demoEmail,
      passwordHash: await bcrypt.hash("Demo@12345", 12),
      role: "user",
      plan: "pro",
      subscriptionStatus: "active",
      billingProvider: "mock",
    });
    console.log(`Seeded demo user: ${demoEmail} / Demo@12345`);
  } else {
    console.log(`Demo user already exists: ${demoEmail}`);
  }

  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
