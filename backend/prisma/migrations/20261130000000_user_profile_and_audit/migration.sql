-- AlterTable
ALTER TABLE `User` ADD COLUMN `creatorUserId` INTEGER NULL,
    ADD COLUMN `dni` VARCHAR(8) NULL,
    ADD COLUMN `firstName` VARCHAR(100) NULL,
    ADD COLUMN `lastName` VARCHAR(100) NULL,
    ADD COLUMN `updaterUserId` INTEGER NULL;

-- CreateIndex
CREATE UNIQUE INDEX `User_dni_key` ON `User`(`dni`);

-- CreateIndex
CREATE INDEX `User_creatorUserId_idx` ON `User`(`creatorUserId`);

-- CreateIndex
CREATE INDEX `User_updaterUserId_idx` ON `User`(`updaterUserId`);

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

