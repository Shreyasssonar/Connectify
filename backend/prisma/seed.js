import "dotenv/config";
import prisma from "../src/lib/prisma.js";

/**
 * Development seed check.
 * Real users are provisioned via Clerk authentication/webhooks; no dummy users are inserted.
 */
async function seed() {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to run development seed script in production.");
    process.exit(1);
  }

  const userCount = await prisma.user.count();
  console.log(`Database ready. Existing user count: ${userCount}`);
}

seed()
  .catch((err) => {
    console.error("Seed check failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
