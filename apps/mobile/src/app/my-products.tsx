// Свои продукты (ФТ.04): статус модерации, причина отклонения, изменение и отправка в общую базу.
import { router } from "expo-router";
import { Alert, RefreshControl } from "react-native";
import { errorMessage, useMyProductsQuery, useSubmitProductMutation } from "@/api/endpoints";
import type { Product } from "@/api/types";
import { Button, Empty, ListItem, Screen, Txt } from "@/components/ui";
import { productSubtitle, productTitle, STATUS_LABEL } from "@/lib/product";
import * as repo from "@/local/repo";
import { usePalette } from "@/theme";

export default function MyProductsScreen() {
  const p = usePalette();
  const { data, isFetching, isError, refetch } = useMyProductsQuery();
  const [submit] = useSubmitProductMutation();
  const items = data?.items ?? [];

  async function edit(product: Product) {
    await repo.cacheProducts([product]);
    router.push({ pathname: "/product/new", params: { editId: product.id } });
  }

  function actions(product: Product) {
    const buttons: { text: string; style?: "cancel" | "destructive"; onPress?: () => void }[] = [];
    if (product.status !== "approved") buttons.push({ text: "Изменить", onPress: () => void edit(product) });
    if (product.status === "private" || product.status === "rejected") {
      buttons.push({
        text: "Предложить в общую базу",
        onPress: async () => {
          const res = await submit(product.id);
          if ("error" in res) Alert.alert("Не удалось отправить", errorMessage(res.error));
        },
      });
    }
    buttons.push({ text: "Закрыть", style: "cancel" });
    const reason = product.rejectReason ? `\nПричина отклонения: ${product.rejectReason}` : "";
    Alert.alert(productTitle(product), `${STATUS_LABEL[product.status]}${reason}`, buttons);
  }

  return (
    <Screen scroll refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={p.accent} />}>
      {isError && (
        <Empty icon="cloud-offline-outline" title="Список доступен при подключении к интернету">
          <Button title="Повторить" variant="secondary" onPress={() => void refetch()} />
        </Empty>
      )}
      {!isError && items.length === 0 && !isFetching && (
        <Empty icon="fast-food-outline" title="Своих продуктов пока нет" text="Создайте продукт, если не нашли его в базе" />
      )}
      {items.map((item) => (
        <ListItem
          key={item.id}
          title={productTitle(item)}
          subtitle={`${STATUS_LABEL[item.status]} · ${productSubtitle(item)}`}
          right={item.status === "rejected" ? <Txt variant="small" color={p.danger}>!</Txt> : undefined}
          onPress={() => actions(item)}
          chevron
        />
      ))}
    </Screen>
  );
}
