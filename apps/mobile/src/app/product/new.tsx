// Создание пользовательского продукта (ФТ.04): КБЖУ на 100 г, проверка данных, отправка в общую базу.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { assessNutrition, productCreateSchema } from "@nutribalance/shared";
import {
  errorMessage,
  useCreateProductMutation,
  useSubmitProductMutation,
  useAdminUpdateProductMutation,
  useUpdateProductMutation,
} from "@/api/endpoints";
import { Button, Field, Notice, Row, Screen, Txt } from "@/components/ui";
import { parseNumber } from "@/lib/format";
import * as repo from "@/local/repo";
import { useAppSelector } from "@/store";
import { spacing, usePalette } from "@/theme";

export default function NewProductScreen() {
  const p = usePalette();
  const params = useLocalSearchParams<{
    meal?: string;
    date?: string;
    barcode?: string;
    name?: string;
    brand?: string;
    editId?: string;
    /** Правка продукта из общей базы администратором. */
    admin?: string;
  }>();
  const online = useAppSelector((s) => s.sync.online);
  const [create, createState] = useCreateProductMutation();
  const [update, updateState] = useUpdateProductMutation();
  const [adminUpdate, adminUpdateState] = useAdminUpdateProductMutation();
  const [submitToBase] = useSubmitProductMutation();

  const [name, setName] = useState(params.name ?? "");
  const [brand, setBrand] = useState(params.brand ?? "");
  const [barcode, setBarcode] = useState(params.barcode ?? "");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [fat, setFat] = useState("");
  const [carbs, setCarbs] = useState("");
  const [piece, setPiece] = useState("");
  const [share, setShare] = useState(Boolean(params.barcode));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Редактирование своего продукта
  useEffect(() => {
    if (!params.editId) return;
    void repo.cachedProduct(params.editId).then((prod) => {
      if (!prod) return;
      setName(prod.name);
      setBrand(prod.brand ?? "");
      setBarcode(prod.barcode ?? "");
      setKcal(String(prod.kcal ?? ""));
      setProtein(String(prod.protein ?? ""));
      setFat(String(prod.fat ?? ""));
      setCarbs(String(prod.carbs ?? ""));
      setPiece(prod.pieceWeightG ? String(prod.pieceWeightG) : "");
      setShare(false);
    });
  }, [params.editId]);

  const input = {
    name,
    brand: brand.trim() || null,
    barcode: barcode.trim() || null,
    kcal: parseNumber(kcal) ?? NaN,
    protein: parseNumber(protein) ?? NaN,
    fat: parseNumber(fat) ?? NaN,
    carbs: parseNumber(carbs) ?? NaN,
    pieceWeightG: parseNumber(piece),
  };
  const parsed = productCreateSchema.safeParse(input);
  const quality = parsed.success ? assessNutrition(parsed.data) : null;

  async function save() {
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    if (!online) {
      setFormError("Создать продукт можно только при подключении к интернету");
      return;
    }
    setErrors({});
    setFormError(null);
    const res = params.editId
      ? params.admin
        ? await adminUpdate({ id: params.editId, body: parsed.data })
        : await update({ id: params.editId, body: parsed.data })
      : await create(parsed.data);
    if ("error" in res) {
      setFormError(errorMessage(res.error));
      return;
    }
    let product = res.data;
    if (share && product.status !== "approved") {
      const submitted = await submitToBase(product.id);
      if ("data" in submitted && submitted.data) product = submitted.data;
    }
    await repo.cacheProducts([product]);
    if (params.meal && params.date) {
      router.replace({ pathname: "/add/portion", params: { productId: product.id, meal: params.meal, date: params.date } });
    } else {
      router.back();
    }
  }

  const numberField = (label: string, value: string, set: (v: string) => void, key: string, suffix = "г") => (
    <View style={{ flex: 1 }}>
      <Field label={label} suffix={suffix} value={value} onChangeText={set} keyboardType="decimal-pad" error={errors[key]} />
    </View>
  );

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: params.editId ? "Изменить продукт" : "Новый продукт" }} />
      <Field label="Название" value={name} onChangeText={setName} error={errors.name} />
      <Field label="Бренд (необязательно)" value={brand} onChangeText={setBrand} />
      <Field label="Штрих-код (необязательно)" value={barcode} onChangeText={setBarcode} keyboardType="number-pad" error={errors.barcode} />

      <Txt bold>Пищевая ценность на 100 г</Txt>
      <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
        {numberField("Калории", kcal, setKcal, "kcal", "ккал")}
        {numberField("Белки", protein, setProtein, "protein")}
      </Row>
      <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
        {numberField("Жиры", fat, setFat, "fat")}
        {numberField("Углеводы", carbs, setCarbs, "carbs")}
      </Row>
      <Field
        label="Вес одной штуки (необязательно)"
        suffix="г"
        value={piece}
        onChangeText={setPiece}
        keyboardType="decimal-pad"
        error={errors.pieceWeightG}
      />

      {quality?.quality === "suspicious" && (
        <Notice
          tone="warning"
          icon="warning-outline"
          text="Калорийность не сходится с белками, жирами и углеводами (4 × Б + 9 × Ж + 4 × У). Проверьте значения на этикетке."
        />
      )}

      {!params.editId && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: share }} onPress={() => setShare(!share)}>
          <Row style={{ alignItems: "flex-start", paddingVertical: spacing.sm }} gap={spacing.md}>
            <Ionicons name={share ? "checkbox" : "square-outline"} size={26} color={p.accent} />
            <View style={{ flex: 1 }}>
              <Txt>Предложить в общую базу</Txt>
              <Txt variant="small" secondary>
                После проверки продукт смогут найти другие пользователи
              </Txt>
            </View>
          </Row>
        </Pressable>
      )}

      {formError && <Notice tone="danger" text={formError} icon="alert-circle-outline" />}
      <Button title="Сохранить" onPress={save} loading={createState.isLoading || updateState.isLoading || adminUpdateState.isLoading} />
    </Screen>
  );
}
