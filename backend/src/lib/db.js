import prisma from "./prisma.js";

export async function connectDB() {
  try {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL environment variable is required");
    }

    await prisma.$queryRaw`SELECT 1`;
    console.log("PostgreSQL (Neon) connected via Prisma");
  } catch (error) {
    console.error("PostgreSQL connection error:", error.message);
    process.exit(1);
  }
}

export async function disconnectDB() {
  await prisma.$disconnect();
}
