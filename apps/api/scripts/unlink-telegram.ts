import { unlinkTelegramByPhone } from '../src/cli/unlink-telegram';
import { loadConfig } from '../src/config';
import { createPrisma } from '../src/db/prisma';

// Usage: npm run admin:unlink-telegram -w @cambo/api -- +85512345678
const phone = process.argv[2];
if (!phone) {
  console.error('Usage: npm run admin:unlink-telegram -w @cambo/api -- <phone>');
  process.exit(1);
}
const prisma = createPrisma(loadConfig().databaseUrl);
unlinkTelegramByPhone(prisma, phone)
  .then((u) =>
    console.log(
      `Telegram unlinked for ${u.name} (${u.phone}). Signed out everywhere. ` +
        'To sign in again, they can choose “Continue with Telegram” and share this phone number.',
    ),
  )
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
