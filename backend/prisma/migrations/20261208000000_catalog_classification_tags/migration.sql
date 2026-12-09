-- CreateTable
CREATE TABLE `TagDimension` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `position` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    UNIQUE INDEX `TagDimension_name_key`(`name`),
    INDEX `TagDimension_creatorUserId_idx`(`creatorUserId`),
    INDEX `TagDimension_updaterUserId_idx`(`updaterUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Tag` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `dimensionId` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `position` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    INDEX `Tag_creatorUserId_idx`(`creatorUserId`),
    INDEX `Tag_updaterUserId_idx`(`updaterUserId`),
    UNIQUE INDEX `Tag_dimensionId_name_key`(`dimensionId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductTag` (
    `productId` INTEGER NOT NULL,
    `tagId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `creatorUserId` INTEGER NULL,

    INDEX `ProductTag_tagId_idx`(`tagId`),
    INDEX `ProductTag_creatorUserId_idx`(`creatorUserId`),
    PRIMARY KEY (`productId`, `tagId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TagDimension` ADD CONSTRAINT `TagDimension_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TagDimension` ADD CONSTRAINT `TagDimension_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Tag` ADD CONSTRAINT `Tag_dimensionId_fkey` FOREIGN KEY (`dimensionId`) REFERENCES `TagDimension`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Tag` ADD CONSTRAINT `Tag_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Tag` ADD CONSTRAINT `Tag_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductTag` ADD CONSTRAINT `ProductTag_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductTag` ADD CONSTRAINT `ProductTag_tagId_fkey` FOREIGN KEY (`tagId`) REFERENCES `Tag`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductTag` ADD CONSTRAINT `ProductTag_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;



-- Seed: an initial proposal of classification dimensions and tags, to be
-- completed by the technical advisor from the UI, and the tags that the two
-- sample technical sheets support. Every insert skips rows that already
-- exist (they may have been created from the UI), and the joins are by name,
-- so a missing row never inserts partial data (test/classification-tags.spec.ts
-- checks the counts).
INSERT INTO `TagDimension` (`name`, `position`, `updatedAt`)
SELECT `seed`.`name`, `seed`.`position`, CURRENT_TIMESTAMP(3)
FROM (
    SELECT 'Industria' AS `name`, 1 AS `position`
    UNION ALL SELECT 'Aplicación o equipo', 2
    UNION ALL SELECT 'Atmósfera', 3
    UNION ALL SELECT 'Contacto con', 4
    UNION ALL SELECT 'Exigencias', 5
) AS `seed`
WHERE NOT EXISTS (
    SELECT 1 FROM `TagDimension` AS `existing`
    WHERE `existing`.`name` = `seed`.`name` COLLATE utf8mb4_unicode_ci
);

INSERT INTO `Tag` (`dimensionId`, `name`, `position`, `updatedAt`)
SELECT `TagDimension`.`id`, `seed`.`name`, `seed`.`position`, CURRENT_TIMESTAMP(3)
FROM (
    SELECT 'Industria' AS `dimension`, 'Siderurgia' AS `name`, 1 AS `position`
    UNION ALL SELECT 'Industria', 'Fundición ferrosa', 2
    UNION ALL SELECT 'Industria', 'Aluminio y no ferrosos', 3
    UNION ALL SELECT 'Industria', 'Cemento y cal', 4
    UNION ALL SELECT 'Industria', 'Vidrio', 5
    UNION ALL SELECT 'Industria', 'Petroquímica y refinería', 6
    UNION ALL SELECT 'Industria', 'Fertilizantes (amoníaco, metanol)', 7
    UNION ALL SELECT 'Industria', 'Cerámica', 8
    UNION ALL SELECT 'Industria', 'Generación de energía y calderas', 9
    UNION ALL SELECT 'Industria', 'Incineración', 10
    UNION ALL SELECT 'Aplicación o equipo', 'Hornos de fusión', 1
    UNION ALL SELECT 'Aplicación o equipo', 'Cucharas', 2
    UNION ALL SELECT 'Aplicación o equipo', 'Canales y artesas de colada', 3
    UNION ALL SELECT 'Aplicación o equipo', 'Hornos de tratamiento térmico', 4
    UNION ALL SELECT 'Aplicación o equipo', 'Hornos rotatorios', 5
    UNION ALL SELECT 'Aplicación o equipo', 'Calderas', 6
    UNION ALL SELECT 'Aplicación o equipo', 'Reformadores y regeneradores', 7
    UNION ALL SELECT 'Aplicación o equipo', 'Lecho de catalizador', 8
    UNION ALL SELECT 'Aplicación o equipo', 'Chimeneas y conductos', 9
    UNION ALL SELECT 'Aplicación o equipo', 'Quemadores', 10
    UNION ALL SELECT 'Aplicación o equipo', 'Aislación de respaldo', 11
    UNION ALL SELECT 'Aplicación o equipo', 'Reparaciones y mantenimiento', 12
    UNION ALL SELECT 'Atmósfera', 'Oxidante', 1
    UNION ALL SELECT 'Atmósfera', 'Reductora', 2
    UNION ALL SELECT 'Atmósfera', 'Hidrógeno', 3
    UNION ALL SELECT 'Atmósfera', 'Monóxido de carbono', 4
    UNION ALL SELECT 'Atmósfera', 'Álcalis', 5
    UNION ALL SELECT 'Atmósfera', 'Compuestos de azufre', 6
    UNION ALL SELECT 'Atmósfera', 'Vapor de agua', 7
    UNION ALL SELECT 'Contacto con', 'Acero o hierro fundido', 1
    UNION ALL SELECT 'Contacto con', 'Aluminio fundido', 2
    UNION ALL SELECT 'Contacto con', 'No ferrosos fundidos (cobre, zinc)', 3
    UNION ALL SELECT 'Contacto con', 'Escoria ácida', 4
    UNION ALL SELECT 'Contacto con', 'Escoria básica', 5
    UNION ALL SELECT 'Contacto con', 'Vidrio fundido', 6
    UNION ALL SELECT 'Contacto con', 'Clínker', 7
    UNION ALL SELECT 'Exigencias', 'Choque térmico', 1
    UNION ALL SELECT 'Exigencias', 'Abrasión o erosión', 2
    UNION ALL SELECT 'Exigencias', 'Carga mecánica a alta temperatura', 3
    UNION ALL SELECT 'Exigencias', 'Aislación térmica', 4
) AS `seed`
JOIN `TagDimension` ON `TagDimension`.`name` = `seed`.`dimension` COLLATE utf8mb4_unicode_ci
WHERE NOT EXISTS (
    SELECT 1 FROM `Tag` AS `existing`
    WHERE `existing`.`dimensionId` = `TagDimension`.`id`
        AND `existing`.`name` = `seed`.`name` COLLATE utf8mb4_unicode_ci
);

INSERT INTO `ProductTag` (`productId`, `tagId`)
SELECT `Product`.`id`, `Tag`.`id`
FROM (
    SELECT 'A023' AS `code`, 'Industria' AS `dimension`, 'Petroquímica y refinería' AS `tag`
    UNION ALL SELECT 'A023', 'Industria', 'Fertilizantes (amoníaco, metanol)'
    UNION ALL SELECT 'A023', 'Aplicación o equipo', 'Reformadores y regeneradores'
    UNION ALL SELECT 'A023', 'Aplicación o equipo', 'Lecho de catalizador'
    UNION ALL SELECT 'A023', 'Atmósfera', 'Oxidante'
    UNION ALL SELECT 'A023', 'Atmósfera', 'Reductora'
    UNION ALL SELECT 'A023', 'Atmósfera', 'Hidrógeno'
    UNION ALL SELECT 'M584', 'Aplicación o equipo', 'Reparaciones y mantenimiento'
) AS `seed`
JOIN `Product` ON `Product`.`code` = `seed`.`code` COLLATE utf8mb4_unicode_ci
JOIN `TagDimension` ON `TagDimension`.`name` = `seed`.`dimension` COLLATE utf8mb4_unicode_ci
JOIN `Tag` ON `Tag`.`dimensionId` = `TagDimension`.`id`
    AND `Tag`.`name` = `seed`.`tag` COLLATE utf8mb4_unicode_ci
WHERE NOT EXISTS (
    SELECT 1 FROM `ProductTag` AS `existing`
    WHERE `existing`.`productId` = `Product`.`id` AND `existing`.`tagId` = `Tag`.`id`
);
