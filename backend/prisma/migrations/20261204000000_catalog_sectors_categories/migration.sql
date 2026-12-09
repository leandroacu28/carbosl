-- CreateTable
CREATE TABLE `Sector` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    UNIQUE INDEX `Sector_name_key`(`name`),
    INDEX `Sector_creatorUserId_idx`(`creatorUserId`),
    INDEX `Sector_updaterUserId_idx`(`updaterUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Category` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorId` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    INDEX `Category_creatorUserId_idx`(`creatorUserId`),
    INDEX `Category_updaterUserId_idx`(`updaterUserId`),
    UNIQUE INDEX `Category_sectorId_name_key`(`sectorId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Sector` ADD CONSTRAINT `Sector_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Sector` ADD CONSTRAINT `Sector_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_sectorId_fkey` FOREIGN KEY (`sectorId`) REFERENCES `Sector`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed: the sectors, and the categories known when the catalog was created.
-- They have no creator because no user created them.
INSERT INTO `Sector` (`name`, `updatedAt`) VALUES
    ('Preformados', CURRENT_TIMESTAMP(3)),
    ('Terminados Aglomerados', CURRENT_TIMESTAMP(3)),
    ('Terminados Monolíticos', CURRENT_TIMESTAMP(3)),
    ('Terminados Básicos', CURRENT_TIMESTAMP(3)),
    ('Terminados Fibras', CURRENT_TIMESTAMP(3));

INSERT INTO `Category` (`sectorId`, `name`, `updatedAt`)
SELECT `Sector`.`id`, `seed`.`name`, CURRENT_TIMESTAMP(3)
FROM `Sector`
CROSS JOIN (
    SELECT 'Aislantes' AS `name`
    UNION ALL SELECT 'Antierosivos'
    UNION ALL SELECT 'Carburo de Silicio'
    UNION ALL SELECT 'Grafitados'
) AS `seed`
WHERE `Sector`.`name` = 'Terminados Monolíticos';
