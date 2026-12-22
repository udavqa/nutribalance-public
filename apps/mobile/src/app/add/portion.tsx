// Выбор порции (ФТ.03): г / мл / шт, пересчет КБЖУ, прием пищи, избранное. Также правка записи.
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { MEAL_LABELS, MEAL_TYPES, portionGrams, scaleNutrients, type MealType, type PortionUnit } from "@nutribalance/shared";
import { useAddFavoriteMutation, useRemoveFavoriteMutation } from "@/api/endpoints";
import type { DiaryEntry, Product } from "@/api/types";
import { Button, Card, Chip, Field, IconButton, Notice, Row, Screen, Segmented, Txt } from "@/components/ui";
import { portionReady } from "@/lib/timings";
import { grams, kcal, parseNumber } from "@/lib/format";
import { nutritionDraft, reviewNutrition, type NutritionDraft } from "@/lib/portion";
import { productSubtitle, productTitle } from "@/lib/product";
import { addProductEntry, updateEntryPortion } from "@/local/actions";
import { useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { useAppSelector } from "@/store";
import { spacing, usePalette } from "@/theme";

const UNIT_LABEL: Record<PortionUnit, string> = { g: "г", ml: "мл", pcs: "шт" };
const GRAM_PRESETS = [50, 100, 150, 200, 250, 300];
const PIECE_PRESETS = [1, 2, 3, 4];

type PortionParams = { productId?: string; entryId?: string; meal: MealType; date: string };

export default function PortionScreen() {
  const params = useLocalSearchParams<PortionParams>();
  const { data, loading } = useLocalQuery(async () => {
    const entry = params.entryId ? await repo.getEntry(params.entryId) : null;
    const product = params.productId ? await repo.cachedProduct(params.productId) : null;
    const favorites = await repo.favoritesCached();
    return { entry, product, isFavorite: favorites.some((f) => f.id === params.productId) };
  }, [params.entryId, params.productId]);

  if (loading) return <Screen>{null}</Screen>;
  if (!data || (params.entryId ? !data.entry : !data.product)) {
    return <Screen><Notice tone="warning" text="Не удалось загрузить данные. Выберите продукт ещё раз." /></Screen>;
  }
  // Обновление кэша не должно сбрасывать ввод для той же записи или продукта.
  return <PortionForm key={data.entry?.id ?? data.product?.id} params={params} {...data} />;
}

function PortionForm({ params, entry, product, isFavorite }: {
  params: PortionParams;
  entry: DiaryEntry | null;
  product: Product | null;
  isFavorite: boolean;
}) {
  const p = usePalette();
  const online = useAppSelector((s) => s.sync.online);
  const [addFavorite] = useAddFavoriteMutation();
  const [removeFavorite] = useRemoveFavoriteMutation();
  const [quantity, setQuantity] = useState(String(entry?.quantity ?? (product?.pieceWeightG ? 1 : 100)));
  const [unit, setUnit] = useState<PortionUnit>(entry?.unit ?? (product?.pieceWeightG ? "pcs" : "g"));
  const [meal, setMeal] = useState<MealType>(entry?.mealType ?? params.meal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<NutritionDraft | null>(null);

  const isQuickEntry = entry?.grams === 0;
  const amount = parseNumber(quantity);
  const amountError = amount != null && (amount <= 0 || amount > 10000)
    ? "Укажите количество больше 0 и не более 10 000" : null;
  const pieceWeight = product?.pieceWeightG ?? null;
  const review = !entry && product ? reviewNutrition(product, draft) : null;

  // Расчет порции: для новой записи — из продукта, для правки — из снимка записи
  let portion: { grams: number; kcal: number; protein: number; fat: number; carbs: number } | null = null;
  if (amount && !amountError) {
    if (entry) {
      const ratio = isQuickEntry ? amount / entry.quantity : (unit === "pcs" && !pieceWeight ? NaN : portionGrams(amount, unit, pieceWeight) / entry.grams);
      if (Number.isFinite(ratio)) {
        portion = {
          grams: isQuickEntry ? 0 : portionGrams(amount, unit, pieceWeight),
          kcal: entry.kcal * ratio,
          protein: entry.protein * ratio,
          fat: entry.fat * ratio,
          carbs: entry.carbs * ratio,
        };
      }
    } else if (review?.per100 && (unit !== "pcs" || pieceWeight)) {
      const g = portionGrams(amount, unit, pieceWeight);
      portion = { grams: g, ...scaleNutrients(review.per100, g) };
    }
  }

  const units: PortionUnit[] = pieceWeight ? ["g", "ml", "pcs"] : ["g", "ml"];

  async function toggleFavorite() {
    if (!product) return;
    if (!online) {
      setError("Избранное меняется только при подключении к интернету");
      return;
    }
    const res = isFavorite ? await removeFavorite(product.id) : await addFavorite(product.id);
    if (!("error" in res)) await repo.cacheProducts([product], { favorite: !isFavorite });
  }

  async function save() {
    if (!portion || !amount) {
      setError("Укажите размер порции");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (entry) {
        await updateEntryPortion(entry, { quantity: amount, unit, mealType: meal, pieceWeightG: pieceWeight });
      } else if (product) {
        await addProductEntry({
          product, date: params.date, mealType: meal, quantity: amount, unit,
          per100Override: draft && review?.per100 ? review.per100 : undefined,
        });
      }
      router.dismissTo({ pathname: "/meal/[meal]", params: { meal, date: params.date } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
      setSaving(false);
    }
  }

  const title = entry ? entry.name : product ? productTitle(product) : "Продукт";

  function nutrientField(key: keyof NutritionDraft, label: string) {
    if (!draft) return null;
    return (
      <View style={{ flex: 1 }}>
        <Field
          label={label}
          accessibilityLabel={`${label} на 100 г`}
          suffix={key === "kcal" ? "ккал" : "г"}
          value={draft[key]}
          onChangeText={(text) => setDraft({ ...draft, [key]: text })}
          error={review?.errors[key]}
          keyboardType="decimal-pad"
          selectTextOnFocus
          editable={!saving}
        />
      </View>
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: entry ? "Изменить порцию" : "Порция" }} />
      <Row style={{ alignItems: "flex-start" }}>
        <View style={{ flex: 1 }} onLayout={() => portionReady(product?.id)}>
          <Txt variant="title">{title}</Txt>
        </View>
        {product && (
          <IconButton
            icon={isFavorite ? "star" : "star-outline"}
            label={isFavorite ? "Убрать из избранного" : "В избранное"}
            color={p.warning}
            onPress={toggleFavorite}
          />
        )}
      </Row>
      {product && !entry && !draft && (
        <Txt variant="small" secondary>
          {productSubtitle(product)}
        </Txt>
      )}
      {product && review && !draft && review.flagged && (
        <Card>
          <Notice
            tone="warning"
            icon="warning-outline"
            text={review.per100
              ? "Данные под вопросом. Сверьте КБЖУ с этикеткой и подтвердите или исправьте значения."
              : "Данные неполные или некорректные. Введите КБЖУ с этикетки, чтобы добавить продукт."}
          />
          <Button title="Исправить КБЖУ" variant="secondary" icon="create-outline" onPress={() => setDraft(nutritionDraft(product))} />
        </Card>
      )}
      {draft && (
        <Card>
          <Txt bold>КБЖУ на 100 г</Txt>
          <Txt secondary variant="small">Изменения сохранятся только в этой записи дневника.</Txt>
          <Row style={{ alignItems: "flex-start" }}>
            {nutrientField("kcal", "Калории")}
            {nutrientField("protein", "Белки")}
          </Row>
          <Row style={{ alignItems: "flex-start" }}>
            {nutrientField("fat", "Жиры")}
            {nutrientField("carbs", "Углеводы")}
          </Row>
          {review?.needsConfirmation && (
            <Notice tone="warning" text="Калорийность по-прежнему расходится с расчётом по БЖУ. Проверьте числа перед добавлением." />
          )}
          <Button title="Вернуть данные из каталога" variant="ghost" disabled={saving} onPress={() => setDraft(null)} />
        </Card>
      )}

      {!isQuickEntry && (
        <>
          <Field
            label="Количество"
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
            suffix={UNIT_LABEL[unit]}
            error={amountError}
            selectTextOnFocus
          />
          <Row gap={spacing.sm} style={{ flexWrap: "wrap" }}>
            {(unit === "pcs" ? PIECE_PRESETS : GRAM_PRESETS).map((v) => (
              <Chip
                key={v}
                label={`${v} ${UNIT_LABEL[unit]}`}
                active={amount === v}
                onPress={() => setQuantity(String(v))}
              />
            ))}
          </Row>
          <Segmented value={unit} onChange={setUnit} options={units.map((u) => ({ value: u, label: UNIT_LABEL[u] }))} />
          {unit === "ml" && (
            <Txt variant="caption" secondary>
              Для жидкостей 1 мл считается равным 1 г
            </Txt>
          )}
        </>
      )}
      {isQuickEntry && (
        <Field label="Количество порций" value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" error={amountError} />
      )}

      <Txt bold>Прием пищи</Txt>
      <Segmented value={meal} onChange={setMeal} options={MEAL_TYPES.map((m) => ({ value: m, label: MEAL_LABELS[m] }))} />

      <Card>
        <Txt variant="small" secondary>
          В порции{portion && portion.grams > 0 ? ` (${grams(portion.grams)} г)` : ""}
        </Txt>
        <Txt variant="heading">{portion ? `${kcal(portion.kcal)} ккал` : "—"}</Txt>
        {portion && (
          <Txt>
            Б {grams(portion.protein)} г · Ж {grams(portion.fat)} г · У {grams(portion.carbs)} г
          </Txt>
        )}
      </Card>

      {error && <Notice tone="danger" text={error} icon="alert-circle-outline" />}
      <Button
        title={entry ? "Сохранить" : review?.needsConfirmation
          ? "Подтвердить и добавить" : `Добавить в ${MEAL_LABELS[meal].toLowerCase()}`}
        onPress={save}
        loading={saving}
        disabled={!portion}
      />
      <Txt variant="caption" secondary center style={{ marginTop: spacing.sm }}>
          {product?.source === "off" ? "Данные: Open Food Facts, лицензия ODbL" : ""}
      </Txt>
    </Screen>
  );
}
