-- CreateTable
CREATE TABLE `Product` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    UNIQUE INDEX `Product_name_key`(`name`),
    UNIQUE INDEX `Product_code_key`(`code`),
    INDEX `Product_categoryId_idx`(`categoryId`),
    INDEX `Product_creatorUserId_idx`(`creatorUserId`),
    INDEX `Product_updaterUserId_idx`(`updaterUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SheetRevision` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `productId` INTEGER NOT NULL,
    `number` INTEGER NOT NULL,
    `date` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creatorUserId` INTEGER NULL,
    `updaterUserId` INTEGER NULL,

    INDEX `SheetRevision_creatorUserId_idx`(`creatorUserId`),
    INDEX `SheetRevision_updaterUserId_idx`(`updaterUserId`),
    UNIQUE INDEX `SheetRevision_productId_number_key`(`productId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SheetValue` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `revisionId` INTEGER NOT NULL,
    `attributeId` INTEGER NOT NULL,
    `text` TEXT NULL,
    `optionId` INTEGER NULL,
    `qualifier` ENUM('EQ', 'LT', 'GT', 'RANGE', 'NOT_APPLICABLE') NULL,
    `minValue` DECIMAL(14, 4) NULL,
    `maxValue` DECIMAL(14, 4) NULL,
    `condition` VARCHAR(100) NULL,

    INDEX `SheetValue_attributeId_idx`(`attributeId`),
    INDEX `SheetValue_optionId_idx`(`optionId`),
    UNIQUE INDEX `SheetValue_revisionId_attributeId_key`(`revisionId`, `attributeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SeriesPoint` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sheetValueId` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,
    `temperature` INTEGER NULL,
    `text` VARCHAR(50) NOT NULL,
    `qualifier` ENUM('EQ', 'LT', 'GT', 'RANGE', 'NOT_APPLICABLE') NOT NULL,
    `minValue` DECIMAL(14, 4) NULL,
    `maxValue` DECIMAL(14, 4) NULL,

    UNIQUE INDEX `SeriesPoint_sheetValueId_position_key`(`sheetValueId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetRevision` ADD CONSTRAINT `SheetRevision_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetRevision` ADD CONSTRAINT `SheetRevision_creatorUserId_fkey` FOREIGN KEY (`creatorUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetRevision` ADD CONSTRAINT `SheetRevision_updaterUserId_fkey` FOREIGN KEY (`updaterUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetValue` ADD CONSTRAINT `SheetValue_revisionId_fkey` FOREIGN KEY (`revisionId`) REFERENCES `SheetRevision`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetValue` ADD CONSTRAINT `SheetValue_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetValue` ADD CONSTRAINT `SheetValue_optionId_fkey` FOREIGN KEY (`optionId`) REFERENCES `AttributeOption`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SeriesPoint` ADD CONSTRAINT `SeriesPoint_sheetValueId_fkey` FOREIGN KEY (`sheetValueId`) REFERENCES `SheetValue`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Seed: the categories and products of the two sample technical sheets.
-- Numeric bounds are what the parser in numeric-value.ts produces for the
-- printed text (test/sample-sheets.spec.ts checks it).
-- The categories may already have been created from the UI.
INSERT INTO `Category` (`sectorId`, `name`, `updatedAt`)
SELECT `Sector`.`id`, `seed`.`name`, CURRENT_TIMESTAMP(3)
FROM (
    SELECT 'Terminados Monolíticos' AS `sector`, 'Autofluyentes' AS `name`
    UNION ALL SELECT 'Terminados Aglomerados', 'Alta Alúmina'
) AS `seed`
JOIN `Sector` ON `Sector`.`name` = `seed`.`sector` COLLATE utf8mb4_unicode_ci
WHERE NOT EXISTS (
    SELECT 1 FROM `Category` AS `existing`
    WHERE `existing`.`sectorId` = `Sector`.`id`
        AND `existing`.`name` = `seed`.`name` COLLATE utf8mb4_unicode_ci
);

INSERT INTO `Product` (`name`, `code`, `categoryId`, `updatedAt`)
SELECT `seed`.`name`, `seed`.`code`, `Category`.`id`, CURRENT_TIMESTAMP(3)
FROM (
    SELECT 'CARBOXITE 101 # 8060/56B' AS `name`, 'A023' AS `code`, 'Terminados Aglomerados' AS `sector`, 'Alta Alúmina' AS `category`
    UNION ALL SELECT 'SUPERFLOW 80 FM', 'M584', 'Terminados Monolíticos', 'Autofluyentes'
) AS `seed`
JOIN `Sector` ON `Sector`.`name` = `seed`.`sector` COLLATE utf8mb4_unicode_ci
JOIN `Category` ON `Category`.`sectorId` = `Sector`.`id`
    AND `Category`.`name` = `seed`.`category` COLLATE utf8mb4_unicode_ci;

INSERT INTO `SheetRevision` (`productId`, `number`, `date`, `updatedAt`)
SELECT `Product`.`id`, `seed`.`number`, `seed`.`date`, CURRENT_TIMESTAMP(3)
FROM (
    SELECT 'A023' AS `code`, 5 AS `number`, DATE '2014-08-29' AS `date`
    UNION ALL SELECT 'M584', 1, DATE '2021-05-11'
) AS `seed`
JOIN `Product` ON `Product`.`code` = `seed`.`code` COLLATE utf8mb4_unicode_ci;

INSERT INTO `SheetValue` (`revisionId`, `attributeId`, `text`, `optionId`, `qualifier`, `minValue`, `maxValue`, `condition`)
SELECT `SheetRevision`.`id`, `Attribute`.`id`, `seed`.`text`, `AttributeOption`.`id`, `seed`.`qualifier`,
    CAST(`seed`.`minValue` AS DECIMAL(14, 4)), CAST(`seed`.`maxValue` AS DECIMAL(14, 4)), `seed`.`condition`
FROM (
    -- The first row only types the columns; it matches no attribute.
    SELECT 'A023' AS `code`, '' AS `attribute`, CAST(NULL AS CHAR(2000)) AS `text`, CAST(NULL AS CHAR(100)) AS `option`,
        CAST(NULL AS CHAR(20)) AS `qualifier`, CAST(NULL AS CHAR(30)) AS `minValue`, CAST(NULL AS CHAR(30)) AS `maxValue`,
        CAST(NULL AS CHAR(100)) AS `condition`
    UNION ALL SELECT 'A023', 'Descripción', 'Refractario aglomerado de muy alta alúmina', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Componente principal', NULL, 'corindón', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Liga', NULL, 'cerámica', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Cocido a', '1450', NULL, 'EQ', '1450', '1450', NULL
    UNION ALL SELECT 'A023', 'Características y utilización', 'Refractario extra denso de muy alta pureza con liga de alúmina libre de fase vítrea. Tiene excepcional resistencia al ataque químico por corrosión tanto en atmósferas reductoras como oxidantes. Es especialmente importante su resistencia al ataque de hidrógeno naciente a altas temperaturas y en atmósferas controladas con bajo punto de saturación del mismo. Se utiliza en revestimientos de regeneradores de gases de síntesis en plantas de amoníaco, metano, etc.; soporte para lecho de catalizador en reformador secundario en plantas de amoníaco, y placas corrugadas para fabricar acetileno por proceso Wulff.', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Al2O3', '> 99', NULL, 'GT', '99', NULL, NULL
    UNION ALL SELECT 'A023', 'SiO2', '< 0.5', NULL, 'LT', NULL, '0.5', NULL
    UNION ALL SELECT 'A023', 'Fe2O3', '< 0.2', NULL, 'LT', NULL, '0.2', NULL
    UNION ALL SELECT 'A023', 'CaO', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'MgO', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'TiO2', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Álcalis', '< 0.2', NULL, 'LT', NULL, '0.2', NULL
    UNION ALL SELECT 'A023', 'SiC', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Cr2O3', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'C', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Densidad aparente', '2.90', NULL, 'EQ', '2.90', '2.90', NULL
    UNION ALL SELECT 'A023', 'Porosidad abierta', '26', NULL, 'EQ', '26', '26', NULL
    UNION ALL SELECT 'A023', 'Temperatura máxima de uso continuo', '1870', NULL, 'EQ', '1870', '1870', NULL
    UNION ALL SELECT 'A023', 'Permeabilidad', '75', NULL, 'EQ', '75', '75', NULL
    UNION ALL SELECT 'A023', 'Módulo resistencia a la compresión en frío', NULL, NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Módulo resistencia a la flexión', NULL, NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'A023', 'Coeficiente expansión térmica medio', '8.9', NULL, 'EQ', '8.9', '8.9', NULL
    UNION ALL SELECT 'A023', 'Variación lineal permanente', '-0.2', NULL, 'EQ', '-0.2', '-0.2', '5 hs, 1665 ºC'
    UNION ALL SELECT 'A023', 'Contracción bajo carga', '3.1', NULL, 'EQ', '3.1', '3.1', '50 hs, 1.7 kg/cm² y 1500 ºC'
    UNION ALL SELECT 'A023', 'Índice de resistencia al spalling', '24', NULL, 'EQ', '24', '24', NULL
    UNION ALL SELECT 'A023', 'Conductividad térmica media', '2.6', NULL, 'EQ', '2.6', '2.6', '1200 ºC'
    UNION ALL SELECT 'A023', 'Calor específico medio', '0.28', NULL, 'EQ', '0.28', '0.28', NULL
    UNION ALL SELECT 'A023', 'Embalaje', 'según formato. Usualmente en pallets, con zunchos metálicos y termocontraíble', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Descripción', 'Hormigón refractario', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Componente principal', NULL, 'bauxita', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Liga', NULL, 'hidráulica', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Instalación por', NULL, 'colado', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Características y utilización', 'Hormigón de bajo cemento con flujo mejorado, que elimina casi completamente la necesidad de vibrado, muy versátil y flexible ante variaciones en la dosificación de agua. El agregado de agua extra para permitir un fácil colado, no produce una reducción significativa en sus propiedades. Las condiciones ambientales no influyen significativamente en los tiempos de fragüe. Aplicaciones típicas: reparaciones generales y colados en espacios de difícil acceso. El agregado de fibras metálicas le confiere mayores mecánicas.', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Al2O3', '> 80', NULL, 'GT', '80', NULL, NULL
    UNION ALL SELECT 'M584', 'SiO2', '< 14', NULL, 'LT', NULL, '14', NULL
    UNION ALL SELECT 'M584', 'Fe2O3', '< 1.2', NULL, 'LT', NULL, '1.2', NULL
    UNION ALL SELECT 'M584', 'CaO', '< 2.5', NULL, 'LT', NULL, '2.5', NULL
    UNION ALL SELECT 'M584', 'MgO', '< 0.3', NULL, 'LT', NULL, '0.3', NULL
    UNION ALL SELECT 'M584', 'TiO2', '< 4', NULL, 'LT', NULL, '4', NULL
    UNION ALL SELECT 'M584', 'Álcalis', '< 1', NULL, 'LT', NULL, '1', NULL
    UNION ALL SELECT 'M584', 'SiC', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Cr2O3', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'C', '--', NULL, 'NOT_APPLICABLE', NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Granulometría', '0 - 6', NULL, 'RANGE', '0', '6', NULL
    UNION ALL SELECT 'M584', 'Material necesario', '2.75', NULL, 'EQ', '2.75', '2.75', NULL
    UNION ALL SELECT 'M584', 'Temperatura máxima de uso continuo', '1700', NULL, 'EQ', '1700', '1700', NULL
    UNION ALL SELECT 'M584', 'Módulo resistencia a la compresión en frío', NULL, NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Dilatación lineal permanente', NULL, NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Límite de almacenamiento', '12 meses en lugar fresco y seco', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Líquido de preparación', NULL, 'agua', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Litros por cada 100 kg de material seco', '5.0 - 6.5', NULL, 'RANGE', '5.0', '6.5', NULL
    UNION ALL SELECT 'M584', 'Embalaje', 'bolsas de 25 kg', NULL, NULL, NULL, NULL, NULL
    UNION ALL SELECT 'M584', 'Forma de entrega', NULL, 'seco', NULL, NULL, NULL, NULL
) AS `seed`
JOIN `Product` ON `Product`.`code` = `seed`.`code` COLLATE utf8mb4_unicode_ci
JOIN `SheetRevision` ON `SheetRevision`.`productId` = `Product`.`id`
JOIN `Attribute` ON `Attribute`.`name` = `seed`.`attribute` COLLATE utf8mb4_unicode_ci
LEFT JOIN `AttributeOption` ON `AttributeOption`.`attributeId` = `Attribute`.`id`
    AND `AttributeOption`.`value` = `seed`.`option` COLLATE utf8mb4_unicode_ci
-- An option row whose option is missing is skipped, never stored empty.
WHERE `seed`.`option` IS NULL OR `AttributeOption`.`id` IS NOT NULL;

INSERT INTO `SeriesPoint` (`sheetValueId`, `position`, `temperature`, `text`, `qualifier`, `minValue`, `maxValue`)
SELECT `SheetValue`.`id`, `seed`.`position`, `seed`.`temperature`, `seed`.`text`, `seed`.`qualifier`,
    CAST(`seed`.`minValue` AS DECIMAL(14, 4)), CAST(`seed`.`maxValue` AS DECIMAL(14, 4))
FROM (
    -- The first row only types the columns; it matches no attribute.
    SELECT 'A023' AS `code`, '' AS `attribute`, 0 AS `position`, CAST(NULL AS SIGNED) AS `temperature`,
        CAST(NULL AS CHAR(50)) AS `text`, CAST(NULL AS CHAR(20)) AS `qualifier`, CAST(NULL AS CHAR(30)) AS `minValue`,
        CAST(NULL AS CHAR(30)) AS `maxValue`
    UNION ALL SELECT 'A023', 'Módulo resistencia a la compresión en frío', 1, NULL, '71', 'EQ', '71', '71'
    UNION ALL SELECT 'A023', 'Módulo resistencia a la flexión', 1, 20, '14', 'EQ', '14', '14'
    UNION ALL SELECT 'A023', 'Módulo resistencia a la flexión', 2, 1350, '3.5', 'EQ', '3.5', '3.5'
    UNION ALL SELECT 'M584', 'Módulo resistencia a la compresión en frío', 1, 110, '> 60', 'GT', '60', NULL
    UNION ALL SELECT 'M584', 'Módulo resistencia a la compresión en frío', 2, 816, '> 70', 'GT', '70', NULL
    UNION ALL SELECT 'M584', 'Módulo resistencia a la compresión en frío', 3, 1400, '> 70', 'GT', '70', NULL
    UNION ALL SELECT 'M584', 'Dilatación lineal permanente', 1, 110, '0 / -0.1', 'RANGE', '-0.1', '0'
    UNION ALL SELECT 'M584', 'Dilatación lineal permanente', 2, 816, '0 / -0.2', 'RANGE', '-0.2', '0'
    UNION ALL SELECT 'M584', 'Dilatación lineal permanente', 3, 1400, '0 / -1.0', 'RANGE', '-1.0', '0'
) AS `seed`
JOIN `Product` ON `Product`.`code` = `seed`.`code` COLLATE utf8mb4_unicode_ci
JOIN `SheetRevision` ON `SheetRevision`.`productId` = `Product`.`id`
JOIN `Attribute` ON `Attribute`.`name` = `seed`.`attribute` COLLATE utf8mb4_unicode_ci
JOIN `SheetValue` ON `SheetValue`.`revisionId` = `SheetRevision`.`id` AND `SheetValue`.`attributeId` = `Attribute`.`id`;
