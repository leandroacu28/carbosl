-- AlterTable
ALTER TABLE `User` ADD COLUMN `permissionProfileId` INTEGER NULL;

-- CreateTable
CREATE TABLE `PermissionProfile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    UNIQUE INDEX `PermissionProfile_name_key`(`name`),
    INDEX `PermissionProfile_creatorUserId_idx`(`creatorUserId`),
    INDEX `PermissionProfile_updaterUserId_idx`(`updaterUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProfilePermission` (
    `profileId` INTEGER NOT NULL,
    `section` ENUM('SELECTOR', 'PRODUCTS', 'SECTORS', 'CATEGORIES', 'ATTRIBUTES', 'TAGS', 'USERS') NOT NULL,
    `level` ENUM('NONE', 'READ', 'FULL') NOT NULL,

    PRIMARY KEY (`profileId`, `section`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `User_permissionProfileId_idx` ON `User`(`permissionProfileId`);

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_permissionProfileId_fkey` FOREIGN KEY (`permissionProfileId`) REFERENCES `PermissionProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PermissionProfile` ADD CONSTRAINT `PermissionProfile_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PermissionProfile` ADD CONSTRAINT `PermissionProfile_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfilePermission` ADD CONSTRAINT `ProfilePermission_profileId_fkey` FOREIGN KEY (`profileId`) REFERENCES `PermissionProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Seed: a profile that reproduces what EMPLOYEE could do before profiles
-- existed (read every catalog section and the selector, no access to users),
-- assigned to every existing EMPLOYEE so nobody gains or loses access. It
-- has no creator because no user created it.
INSERT INTO `PermissionProfile` (`name`, `updatedAt`) VALUES
    ('Empleado (heredado)', CURRENT_TIMESTAMP(3));

INSERT INTO `ProfilePermission` (`profileId`, `section`, `level`)
SELECT `PermissionProfile`.`id`, `seed`.`section`, `seed`.`level`
FROM `PermissionProfile`
CROSS JOIN (
    SELECT 'SELECTOR' AS `section`, 'READ' AS `level`
    UNION ALL SELECT 'PRODUCTS', 'READ'
    UNION ALL SELECT 'SECTORS', 'READ'
    UNION ALL SELECT 'CATEGORIES', 'READ'
    UNION ALL SELECT 'ATTRIBUTES', 'READ'
    UNION ALL SELECT 'TAGS', 'READ'
    UNION ALL SELECT 'USERS', 'NONE'
) AS `seed`
WHERE `PermissionProfile`.`name` = 'Empleado (heredado)';

UPDATE `User`
SET `permissionProfileId` = (
    SELECT `id` FROM `PermissionProfile` WHERE `name` = 'Empleado (heredado)'
)
WHERE `role` = 'EMPLOYEE';
