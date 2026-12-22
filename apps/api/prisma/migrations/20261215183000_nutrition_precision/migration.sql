-- Сохраняем исходные значения и результаты расчётов до округления для экрана.
-- Расширение точности сохраняет старые записи без пересчёта по текущему каталогу.
BEGIN;

ALTER TABLE "products"
    ALTER COLUMN "kcal" TYPE DECIMAL(65, 30),
    ALTER COLUMN "protein" TYPE DECIMAL(65, 30),
    ALTER COLUMN "fat" TYPE DECIMAL(65, 30),
    ALTER COLUMN "carbs" TYPE DECIMAL(65, 30),
    ALTER COLUMN "piece_weight_g" TYPE DECIMAL(65, 30);

ALTER TABLE "product_submissions"
    ALTER COLUMN "kcal" TYPE DECIMAL(65, 30),
    ALTER COLUMN "protein" TYPE DECIMAL(65, 30),
    ALTER COLUMN "fat" TYPE DECIMAL(65, 30),
    ALTER COLUMN "carbs" TYPE DECIMAL(65, 30);

ALTER TABLE "diary_entries"
    ALTER COLUMN "quantity" TYPE DECIMAL(65, 30),
    ALTER COLUMN "grams" TYPE DECIMAL(65, 30),
    ALTER COLUMN "kcal" TYPE DECIMAL(65, 30),
    ALTER COLUMN "protein" TYPE DECIMAL(65, 30),
    ALTER COLUMN "fat" TYPE DECIMAL(65, 30),
    ALTER COLUMN "carbs" TYPE DECIMAL(65, 30);

ALTER TABLE "activities"
    ALTER COLUMN "kcal" TYPE DECIMAL(65, 30);

COMMIT;
