-- The seeded units wrote degrees with the masculine ordinal (º, U+00BA)
-- instead of the degree sign (°, U+00B0). Kelvin takes no degree sign at all.
UPDATE `Attribute`
SET `unit` = REPLACE(REPLACE(`unit`, 'ºK', 'K'), 'º', '°')
WHERE `unit` LIKE '%º%';
