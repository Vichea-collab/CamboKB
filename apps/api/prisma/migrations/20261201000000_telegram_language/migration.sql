-- CreateTable
CREATE TABLE "TelegramPreference" (
    "telegramUserId" BIGINT NOT NULL,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramPreference_pkey" PRIMARY KEY ("telegramUserId")
);
