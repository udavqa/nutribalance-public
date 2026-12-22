// Поиск продукта (ФТ.03): недавние и избранное, поиск по названию, сканер, создание продукта.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from "react-native";
import { MEAL_LABELS, type MealType } from "@nutribalance/shared";
import { useSearchProductsQuery } from "@/api/endpoints";
import type { Product } from "@/api/types";
import { Button, Empty, ListItem, Row, Segmented, Txt } from "@/components/ui";
import { recordTime } from "@/lib/timings";
import { productSubtitle, productTitle } from "@/lib/product";
import { useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { useAppSelector } from "@/store";
import { font, HIT, radius, spacing, usePalette } from "@/theme";

export default function AddScreen() {
  const p = usePalette();
  const { meal, date } = useLocalSearchParams<{ meal: MealType; date: string }>();
  const online = useAppSelector((s) => s.sync.online);
  const [query, setQuery] = useState("");
  const [{ q, page }, setSearch] = useState({ q: "", page: 1 });
  const [tab, setTab] = useState<"recent" | "favorites">("recent");
  const pending = useRef<{ text: string; start: number } | null>(null);
  const term = query.trim();
  const searching = q.length >= 2;

  // Новый запрос и его первая страница должны попадать в API одним обновлением.
  useEffect(() => {
    const timer = setTimeout(() => setSearch({ q: term, page: 1 }), 350);
    return () => clearTimeout(timer);
  }, [term]);

  const remote = useSearchProductsQuery({ q, page }, { skip: !searching || !online });
  const offline = useLocalQuery(() => (searching ? repo.searchCached(q) : Promise.resolve([])), [q, searching]);
  const lists = useLocalQuery(async () => ({ recent: await repo.recentCached(), favorites: await repo.favoritesCached() }), []);

  const items: Product[] = searching
    ? online && !remote.isError
      ? (remote.currentData?.items ?? [])
      : (offline.data ?? [])
    : (lists.data?.[tab] ?? []);

  async function open(product: Product) {
    await repo.cacheProducts([product]);
    router.push({ pathname: "/add/portion", params: { productId: product.id, meal, date } });
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <Txt secondary variant="small">
          Добавить в: {MEAL_LABELS[meal]}
        </Txt>
        <Row style={{ backgroundColor: p.surface, borderRadius: radius.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: p.border }}>
          <Ionicons name="search" size={20} color={p.textSecondary} />
          <TextInput
            value={query}
            onChangeText={(text) => {
              const next = text.trim();
              if (next !== term) {
                pending.current = next.length >= 2 && online ? { text: next, start: performance.now() } : null;
              }
              setQuery(text);
            }}
            placeholder="Название продукта"
            placeholderTextColor={p.textSecondary}
            autoFocus
            returnKeyType="search"
            style={{ flex: 1, minHeight: HIT, fontSize: font.body, color: p.text }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Сканировать штрих-код"
            onPress={() => router.push({ pathname: "/add/scan", params: { meal, date } })}
            style={{ width: HIT, height: HIT, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="barcode-outline" size={28} color={p.accent} />
          </Pressable>
        </Row>
        {!searching && (
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "recent", label: "Недавние" },
              { value: "favorites", label: "Избранное" },
            ]}
          />
        )}
        {searching && !online && (
          <Txt variant="small" secondary>
            Нет сети — поиск среди сохраненных на устройстве продуктов
          </Txt>
        )}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => {
          const row = <ListItem title={productTitle(item)} subtitle={productSubtitle(item)} onPress={() => open(item)} chevron />;
          if (index !== 0 || !online || !searching || !remote.currentData || remote.isError || page !== 1) return row;
          return (
            <View key={q} onLayout={() => {
              const attempt = pending.current;
              if (!attempt || attempt.text !== q) return;
              pending.current = null;
              recordTime("search", attempt.start);
            }}>
              {row}
            </View>
          );
        }}
        onEndReached={() => {
          if (online && searching && term === q && remote.currentData?.hasMore && !remote.isFetching) {
            setSearch({ q, page: page + 1 });
          }
        }}
        ListEmptyComponent={
          remote.isFetching ? (
            <ActivityIndicator color={p.accent} style={{ marginTop: spacing.xl }} />
          ) : searching ? (
            <Empty icon="search-outline" title="Ничего не найдено" text="Попробуйте другое название или создайте продукт">
              <Button
                title="Создать продукт"
                variant="secondary"
                icon="add"
                onPress={() => router.push({ pathname: "/product/new", params: { meal, date, name: query.trim() } })}
              />
            </Empty>
          ) : (
            <Empty
              icon={tab === "recent" ? "time-outline" : "star-outline"}
              title={tab === "recent" ? "Здесь появятся недавние продукты" : "Нет избранных продуктов"}
              text="Найдите продукт по названию или отсканируйте штрих-код"
            />
          )
        }
        ListFooterComponent={
          searching && items.length > 0 ? (
            <Button
              title="Нет нужного? Создать продукт"
              variant="ghost"
              onPress={() => router.push({ pathname: "/product/new", params: { meal, date, name: query.trim() } })}
            />
          ) : undefined
        }
      />
    </View>
  );
}
