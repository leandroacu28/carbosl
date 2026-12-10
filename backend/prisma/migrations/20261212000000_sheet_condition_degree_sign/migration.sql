-- Test conditions were typed with the masculine ordinal (º, U+00BA) for degrees.
-- Only "ºC" and "ºK" are touched, so a legitimate "N.º" stays as it is.
-- Kelvin takes no degree sign at all.
UPDATE `SheetValue`
SET `condition` = REPLACE(REPLACE(`condition`, 'ºK', 'K'), 'ºC', '°C')
WHERE `condition` LIKE '%ºC%' OR `condition` LIKE '%ºK%';
