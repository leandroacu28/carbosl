-- CreateTable
CREATE TABLE `Attribute` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `unit` VARCHAR(30) NULL,
    `block` ENUM('HEADER', 'CHEMICAL_COMPOSITION', 'PHYSICAL_PROPERTIES', 'OTHER') NOT NULL,
    `valueType` ENUM('TEXT', 'OPTION', 'NUMBER', 'SERIES') NOT NULL,
    `filterable` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    UNIQUE INDEX `Attribute_name_key`(`name`),
    INDEX `Attribute_creatorUserId_idx`(`creatorUserId`),
    INDEX `Attribute_updaterUserId_idx`(`updaterUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttributeOption` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `attributeId` INTEGER NOT NULL,
    `value` VARCHAR(100) NOT NULL,
    `position` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `AttributeOption_attributeId_value_key`(`attributeId`, `value`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorAttribute` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorId` INTEGER NOT NULL,
    `attributeId` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,
    `required` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SectorAttribute_attributeId_idx`(`attributeId`),
    UNIQUE INDEX `SectorAttribute_sectorId_attributeId_key`(`sectorId`, `attributeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Attribute` ADD CONSTRAINT `Attribute_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attribute` ADD CONSTRAINT `Attribute_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttributeOption` ADD CONSTRAINT `AttributeOption_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SectorAttribute` ADD CONSTRAINT `SectorAttribute_sectorId_fkey` FOREIGN KEY (`sectorId`) REFERENCES `Sector`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SectorAttribute` ADD CONSTRAINT `SectorAttribute_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Seed: the attributes printed on the technical sheets of Carboxite 101
-- (Terminados Aglomerados) and Superflow 80 FM (Terminados Monolíticos), and
-- the templates of those two sectors. They have no creator because no user
-- created them.
INSERT INTO `Attribute` (`name`, `unit`, `block`, `valueType`, `filterable`, `updatedAt`) VALUES
    ('Descripción', NULL, 'HEADER', 'TEXT', false, CURRENT_TIMESTAMP(3)),
    ('Componente principal', NULL, 'HEADER', 'OPTION', true, CURRENT_TIMESTAMP(3)),
    ('Liga', NULL, 'HEADER', 'OPTION', true, CURRENT_TIMESTAMP(3)),
    ('Cocido a', 'ºC', 'HEADER', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Instalación por', NULL, 'HEADER', 'OPTION', true, CURRENT_TIMESTAMP(3)),
    ('Características y utilización', NULL, 'HEADER', 'TEXT', false, CURRENT_TIMESTAMP(3)),
    ('Al2O3', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('SiO2', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Fe2O3', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('CaO', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('MgO', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('TiO2', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Álcalis', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('SiC', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Cr2O3', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('C', '%', 'CHEMICAL_COMPOSITION', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Densidad aparente', 'g/cm³', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Porosidad abierta', '%', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Temperatura máxima de uso continuo', 'ºC', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Permeabilidad', 'cdarcy', 'PHYSICAL_PROPERTIES', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Módulo resistencia a la compresión en frío', 'N/mm²', 'PHYSICAL_PROPERTIES', 'SERIES', true, CURRENT_TIMESTAMP(3)),
    ('Módulo resistencia a la flexión', 'N/mm²', 'PHYSICAL_PROPERTIES', 'SERIES', false, CURRENT_TIMESTAMP(3)),
    ('Coeficiente expansión térmica medio', '1/ºC x 10-6', 'PHYSICAL_PROPERTIES', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Variación lineal permanente', '%', 'PHYSICAL_PROPERTIES', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Contracción bajo carga', '%', 'PHYSICAL_PROPERTIES', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Índice de resistencia al spalling', '%', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Conductividad térmica media', 'W/ºK.m', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Calor específico medio', 'cal/g/ºC', 'PHYSICAL_PROPERTIES', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Granulometría', 'mm', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Material necesario', 'g/cm³', 'PHYSICAL_PROPERTIES', 'NUMBER', true, CURRENT_TIMESTAMP(3)),
    ('Dilatación lineal permanente', '%', 'PHYSICAL_PROPERTIES', 'SERIES', false, CURRENT_TIMESTAMP(3)),
    ('Embalaje', NULL, 'OTHER', 'TEXT', false, CURRENT_TIMESTAMP(3)),
    ('Límite de almacenamiento', NULL, 'OTHER', 'TEXT', false, CURRENT_TIMESTAMP(3)),
    ('Líquido de preparación', NULL, 'OTHER', 'OPTION', true, CURRENT_TIMESTAMP(3)),
    ('Litros por cada 100 kg de material seco', 'L', 'OTHER', 'NUMBER', false, CURRENT_TIMESTAMP(3)),
    ('Forma de entrega', NULL, 'OTHER', 'OPTION', true, CURRENT_TIMESTAMP(3));

INSERT INTO `AttributeOption` (`attributeId`, `value`, `position`)
SELECT `Attribute`.`id`, `seed`.`value`, `seed`.`position`
FROM `Attribute`
JOIN (
    SELECT 'Componente principal' AS `name`, 'corindón' AS `value`, 1 AS `position`
    UNION ALL SELECT 'Componente principal', 'bauxita', 2
    UNION ALL SELECT 'Liga', 'cerámica', 1
    UNION ALL SELECT 'Liga', 'hidráulica', 2
    UNION ALL SELECT 'Instalación por', 'colado', 1
    UNION ALL SELECT 'Líquido de preparación', 'agua', 1
    UNION ALL SELECT 'Forma de entrega', 'seco', 1
) AS `seed` ON `seed`.`name` COLLATE utf8mb4_unicode_ci = `Attribute`.`name`;

INSERT INTO `SectorAttribute` (`sectorId`, `attributeId`, `position`, `required`, `updatedAt`)
SELECT `Sector`.`id`, `Attribute`.`id`, `seed`.`position`, `seed`.`required`, CURRENT_TIMESTAMP(3)
FROM `Sector`
CROSS JOIN (
    SELECT 'Descripción' AS `name`, 1 AS `position`, true AS `required`
    UNION ALL SELECT 'Componente principal', 2, true
    UNION ALL SELECT 'Liga', 3, true
    UNION ALL SELECT 'Cocido a', 4, false
    UNION ALL SELECT 'Características y utilización', 5, false
    UNION ALL SELECT 'Al2O3', 6, false
    UNION ALL SELECT 'SiO2', 7, false
    UNION ALL SELECT 'Fe2O3', 8, false
    UNION ALL SELECT 'CaO', 9, false
    UNION ALL SELECT 'MgO', 10, false
    UNION ALL SELECT 'TiO2', 11, false
    UNION ALL SELECT 'Álcalis', 12, false
    UNION ALL SELECT 'SiC', 13, false
    UNION ALL SELECT 'Cr2O3', 14, false
    UNION ALL SELECT 'C', 15, false
    UNION ALL SELECT 'Densidad aparente', 16, false
    UNION ALL SELECT 'Porosidad abierta', 17, false
    UNION ALL SELECT 'Temperatura máxima de uso continuo', 18, true
    UNION ALL SELECT 'Permeabilidad', 19, false
    UNION ALL SELECT 'Módulo resistencia a la compresión en frío', 20, false
    UNION ALL SELECT 'Módulo resistencia a la flexión', 21, false
    UNION ALL SELECT 'Coeficiente expansión térmica medio', 22, false
    UNION ALL SELECT 'Variación lineal permanente', 23, false
    UNION ALL SELECT 'Contracción bajo carga', 24, false
    UNION ALL SELECT 'Índice de resistencia al spalling', 25, false
    UNION ALL SELECT 'Conductividad térmica media', 26, false
    UNION ALL SELECT 'Calor específico medio', 27, false
    UNION ALL SELECT 'Embalaje', 28, false
) AS `seed`
JOIN `Attribute` ON `Attribute`.`name` = `seed`.`name` COLLATE utf8mb4_unicode_ci
WHERE `Sector`.`name` = 'Terminados Aglomerados';

INSERT INTO `SectorAttribute` (`sectorId`, `attributeId`, `position`, `required`, `updatedAt`)
SELECT `Sector`.`id`, `Attribute`.`id`, `seed`.`position`, `seed`.`required`, CURRENT_TIMESTAMP(3)
FROM `Sector`
CROSS JOIN (
    SELECT 'Descripción' AS `name`, 1 AS `position`, true AS `required`
    UNION ALL SELECT 'Componente principal', 2, true
    UNION ALL SELECT 'Liga', 3, true
    UNION ALL SELECT 'Instalación por', 4, false
    UNION ALL SELECT 'Características y utilización', 5, false
    UNION ALL SELECT 'Al2O3', 6, false
    UNION ALL SELECT 'SiO2', 7, false
    UNION ALL SELECT 'Fe2O3', 8, false
    UNION ALL SELECT 'CaO', 9, false
    UNION ALL SELECT 'MgO', 10, false
    UNION ALL SELECT 'TiO2', 11, false
    UNION ALL SELECT 'Álcalis', 12, false
    UNION ALL SELECT 'SiC', 13, false
    UNION ALL SELECT 'Cr2O3', 14, false
    UNION ALL SELECT 'C', 15, false
    UNION ALL SELECT 'Granulometría', 16, false
    UNION ALL SELECT 'Material necesario', 17, false
    UNION ALL SELECT 'Temperatura máxima de uso continuo', 18, true
    UNION ALL SELECT 'Módulo resistencia a la compresión en frío', 19, false
    UNION ALL SELECT 'Dilatación lineal permanente', 20, false
    UNION ALL SELECT 'Límite de almacenamiento', 21, false
    UNION ALL SELECT 'Líquido de preparación', 22, false
    UNION ALL SELECT 'Litros por cada 100 kg de material seco', 23, false
    UNION ALL SELECT 'Embalaje', 24, false
    UNION ALL SELECT 'Forma de entrega', 25, false
) AS `seed`
JOIN `Attribute` ON `Attribute`.`name` = `seed`.`name` COLLATE utf8mb4_unicode_ci
WHERE `Sector`.`name` = 'Terminados Monolíticos';
