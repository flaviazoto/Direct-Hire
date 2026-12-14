// Creates or resets a staff login. The password is read from the terminal, never from arguments.
//   npm run create-user -- --email you@office.com --name "Your Name" --role ADMIN
import "dotenv/config";
import readline from "node:readline";
import bcrypt from "bcryptjs";
import { PrismaClient, type Role } from "@prisma/client";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function ask(q: string): Promise<string> {
  if (process.env.NEW_USER_PASSWORD) return process.env.NEW_USER_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(q, (a) => { rl.close(); res(a); }));
}

async function main() {
  const email = arg("email")?.toLowerCase();
  const name = arg("name") ?? email;
  const role = (arg("role") ?? "ADMIN").toUpperCase() as Role;
  if (!email || !["ADMIN", "LAWYER", "STAFF"].includes(role)) {
    console.error('Usage: npm run create-user -- --email you@office.com --name "Your Name" [--role ADMIN|LAWYER|STAFF]');
    process.exit(1);
  }
  const password = await ask("Password (min 10 characters): ");
  if (password.length < 10) throw new Error("Password must be at least 10 characters");
  const prisma = new PrismaClient();
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({ where: { email }, update: { passwordHash, role, active: true }, create: { email, name: name!, role, passwordHash } });
  console.log(`User ${email} (${role}) is ready.`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
