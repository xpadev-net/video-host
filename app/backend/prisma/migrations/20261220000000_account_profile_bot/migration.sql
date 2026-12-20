-- DropForeignKey
ALTER TABLE `User` DROP FOREIGN KEY `User_accountId_fkey`;

-- AlterTable
ALTER TABLE `User` ADD COLUMN `kind` ENUM('HUMAN', 'BOT') NOT NULL DEFAULT 'HUMAN',
    MODIFY `accountId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `AuthUser` ADD COLUMN `defaultProfileId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `BotManager` (
    `botId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,

    INDEX `BotManager_accountId_idx`(`accountId`),
    PRIMARY KEY (`botId`, `accountId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BotCredential` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `botId` VARCHAR(191) NOT NULL,
    `issuedById` VARCHAR(191) NOT NULL,
    `kind` ENUM('API_KEY', 'OIDC') NOT NULL,
    `keyDigest` CHAR(64) NULL,
    `issuer` VARCHAR(512) NULL,
    `subject` VARCHAR(512) NULL,
    `identityDigest` CHAR(64) NULL,
    `scopes` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,

    UNIQUE INDEX `BotCredential_keyDigest_key`(`keyDigest`),
    UNIQUE INDEX `BotCredential_identityDigest_key`(`identityDigest`),
    INDEX `BotCredential_botId_issuedById_idx`(`botId`, `issuedById`),
    INDEX `BotCredential_issuedById_idx`(`issuedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `AuthUser_defaultProfileId_key` ON `AuthUser`(`defaultProfileId`);

-- AddForeignKey
ALTER TABLE `BotManager` ADD CONSTRAINT `BotManager_botId_fkey` FOREIGN KEY (`botId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BotManager` ADD CONSTRAINT `BotManager_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `AuthUser`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BotCredential` ADD CONSTRAINT `BotCredential_botId_fkey` FOREIGN KEY (`botId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BotCredential` ADD CONSTRAINT `BotCredential_issuedById_fkey` FOREIGN KEY (`issuedById`) REFERENCES `AuthUser`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `AuthUser`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AuthUser` ADD CONSTRAINT `AuthUser_defaultProfileId_fkey` FOREIGN KEY (`defaultProfileId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Only a human profile can be owned. Existing rows are human even for
-- accounts created without login credentials.
ALTER TABLE `User` ADD CONSTRAINT `User_owner_kind` CHECK (
    (`kind` = 'HUMAN' AND `accountId` IS NOT NULL)
    OR (`kind` = 'BOT' AND `accountId` IS NULL)
);

-- Match the existing profile picker order. Empty accounts remain in onboarding.
UPDATE `AuthUser` AS a SET `defaultProfileId` = (
    SELECT u.`id` FROM `User` AS u WHERE u.`accountId` = a.`id`
    ORDER BY u.`createdAt`, u.`id` LIMIT 1
);
