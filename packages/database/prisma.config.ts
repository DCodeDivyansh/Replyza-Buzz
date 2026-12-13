import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";

const currentDirectory = path.dirname(
  fileURLToPath(import.meta.url)
);

dotenv.config({
  path: path.resolve(currentDirectory, "../../.env")
});

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations"
  },

  datasource: {
    url:
      process.env.DIRECT_URL ||
      process.env.DATABASE_URL ||
      "postgresql://postgres:pass@127.0.0.1:5433/replyza_test"
  }
});