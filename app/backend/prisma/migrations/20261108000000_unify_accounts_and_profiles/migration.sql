-- Unify legacy User/profile rows into AuthUser accounts.
--
-- Fresh databases have no rows to migrate. Existing populated databases keep
-- their linked default profile, additional AuthProfile memberships, and turn
-- any remaining unlinked profiles into credentialless legacy accounts so all
-- User rows satisfy the new required accountId relation.

-- DropForeignKey
ALTER TABLE `User` DROP FOREIGN KEY `User_authUserId_fkey`;

-- DropForeignKey
ALTER TABLE `AuthProfile` DROP FOREIGN KEY `AuthProfile_authUserId_fkey`;

-- DropForeignKey
ALTER TABLE `AuthProfile` DROP FOREIGN KEY `AuthProfile_profileId_fkey`;

-- DropIndex
DROP INDEX `User_authUserId_key` ON `User`;

-- DropIndex
DROP INDEX `User_kind_createdAt_idx` ON `User`;

-- AlterTable: add nullable while existing rows are backfilled below.
ALTER TABLE `User` ADD COLUMN `accountId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `AuthUser` ADD COLUMN `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
    MODIFY `email` VARCHAR(320) NULL;

-- Backfill default profiles linked through the old User.authUserId relation.
UPDATE `User` SET `accountId` = `authUserId` WHERE `authUserId` IS NOT NULL;

-- Backfill additional profiles linked through the old AuthProfile table.
UPDATE `User` u
JOIN `AuthProfile` ap ON ap.`profileId` = u.`id`
SET u.`accountId` = ap.`authUserId`
WHERE u.`accountId` IS NULL;

-- Unlinked legacy profiles become credentialless accounts. There is no login
-- identity for them, so email is NULL and the profile itself is the account's
-- only profile.
INSERT INTO `AuthUser` (`id`, `name`, `email`, `emailVerified`, `image`, `createdAt`, `updatedAt`, `role`)
SELECT CONCAT('legacy-profile-', u.`id`), u.`name`, NULL, false, u.`avatarUrl`, u.`createdAt`, u.`updatedAt`, u.`role`
FROM `User` u
WHERE u.`accountId` IS NULL;

UPDATE `User`
SET `accountId` = CONCAT('legacy-profile-', `id`)
WHERE `accountId` IS NULL;

-- Preserve account role from the old default profile before dropping User.role.
UPDATE `AuthUser` a
JOIN `User` u ON u.`authUserId` = a.`id`
SET a.`role` = IF(u.`role` = 'ADMIN', 'ADMIN', a.`role`);

-- Drop old profile-account columns after backfill.
ALTER TABLE `User` DROP COLUMN `authUserId`,
    DROP COLUMN `kind`,
    DROP COLUMN `role`;

ALTER TABLE `User` MODIFY COLUMN `accountId` VARCHAR(191) NOT NULL;

-- DropTable
DROP TABLE `AuthProfile`;

-- CreateIndex
CREATE INDEX `User_accountId_createdAt_idx` ON `User`(`accountId`, `createdAt`);

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `AuthUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Match the application-managed update timestamp in the current schema.
-- AlterTable
ALTER TABLE `AccessInvitation` ALTER COLUMN `updatedAt` DROP DEFAULT;
