// Модерация продуктов (ФТ.04): только для роли «администратор».
// Вкладки: очередь на проверку и вся база (исправить или скрыть ошибочный продукт).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import {
  errorMessage,
  useApproveMutation,
  useHideProductMutation,
  useModerationQuery,
  useRejectMutation,
  useSearchProductsQuery,
} from "@/api/endpoints";
import type { Product } from "@/api/types";
import { Button, Card, Empty, Field, Notice, Row, Screen, Segmented, Txt } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { productSubtitle, productTitle, SOURCE_LABEL } from "@/lib/product";
import * as repo from "@/local/repo";
import { spacing, usePalette } from "@/theme";

export default function AdminScreen() {
  const [tab, setTab] = useState<"queue" | "base">("queue");
  return (
    <Screen scroll>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "queue", label: "На проверке" },
          { value: "base", label: "Вся база" },
        ]}
      />
      {tab === "queue" ? <Queue /> : <Base />}
    </Screen>
  );
}

function Queue() {
  const { data, isFetching, isError, refetch } = useModerationQuery();
  const items = data?.items ?? [];
  return (
    <>
      <Button title="Обновить" variant="ghost" icon="refresh" onPress={() => void refetch()} loading={isFetching} />
      {isError && <Notice tone="danger" text="Не удалось загрузить очередь модерации" />}
      {!isError && !isFetching && items.length === 0 && (
        <Empty icon="checkmark-done-outline" title="Очередь пуста" text="Новых продуктов на проверку нет" />
      )}
      {items.map((item) => (
        <ModerationCard key={item.id} product={item} />
      ))}
    </>
  );
}

function Base() {
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const { data, isFetching } = useSearchProductsQuery({ q, page: 1 }, { skip: q.length < 2 });
  const items = (data?.items ?? []).filter((item) => item.status === "approved");

  return (
    <>
      <Field label="Поиск по общей базе" value={query} onChangeText={setQuery} placeholder="Название продукта" />
      {q.length >= 2 && !isFetching && items.length === 0 && <Empty icon="search-outline" title="Ничего не найдено" />}
      {items.map((item) => (
        <BaseCard key={item.id} product={item} />
      ))}
    </>
  );
}

function BaseCard({ product }: { product: Product }) {
  const p = usePalette();
  const [hide, hiding] = useHideProductMutation();
  const [error, setError] = useState<string | null>(null);

  async function edit() {
    await repo.cacheProducts([product]);
    router.push({ pathname: "/product/new", params: { editId: product.id, admin: "1" } });
  }

  function confirmHide() {
    confirmAction({
      title: "Скрыть продукт?",
      message: `${productTitle(product)} пропадет из поиска. Записи в дневниках пользователей не изменятся.`,
      confirmText: "Скрыть",
      onConfirm: async () => {
        const res = await hide(product.id);
        if ("error" in res) setError(errorMessage(res.error));
      },
    });
  }

  return (
    <Card>
      <Txt bold>{productTitle(product)}</Txt>
      <Txt variant="small" secondary>
        {productSubtitle(product)}
      </Txt>
      <Txt variant="small" secondary>
        Источник: {SOURCE_LABEL[product.source]}
        {product.barcode ? ` · штрих-код ${product.barcode}` : ""}
      </Txt>
      {product.quality === "suspicious" && (
        <Notice tone="warning" icon="warning-outline" text="Калорийность не сходится с БЖУ" />
      )}
      {error && <Txt variant="small" color={p.danger}>{error}</Txt>}
      <Row gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Button title="Изменить" variant="secondary" icon="create-outline" onPress={edit} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Скрыть" variant="danger" onPress={confirmHide} loading={hiding.isLoading} />
        </View>
      </Row>
    </Card>
  );
}

function ModerationCard({ product }: { product: Product }) {
  const p = usePalette();
  const [approve, approving] = useApproveMutation();
  const [reject, rejecting] = useRejectMutation();
  const [reason, setReason] = useState("");
  const [rejectMode, setRejectMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onApprove() {
    const res = await approve(product.id);
    if ("error" in res) setError(errorMessage(res.error));
  }

  async function onReject() {
    if (reason.trim().length < 3) {
      setError("Укажите причину отклонения");
      return;
    }
    const res = await reject({ id: product.id, reason: reason.trim() });
    if ("error" in res) setError(errorMessage(res.error));
  }

  return (
    <Card>
      <Txt variant="title">{productTitle(product)}</Txt>
      <Txt variant="small" secondary>
        {productSubtitle(product)}
      </Txt>
      <Txt variant="small" secondary>
        {product.barcode ? `Штрих-код ${product.barcode}` : "Без штрих-кода"}
        {product.authorEmail ? ` · автор ${product.authorEmail}` : ""}
      </Txt>
      {product.quality === "suspicious" && (
        <Notice tone="warning" icon="warning-outline" text="Калорийность не сходится с БЖУ — проверьте по этикетке" />
      )}
      {rejectMode && <Field label="Причина отклонения" value={reason} onChangeText={setReason} autoFocus />}
      {error && <Txt variant="small" color={p.danger}>{error}</Txt>}
      <Row gap={spacing.sm}>
        {rejectMode ? (
          <>
            <View style={{ flex: 1 }}>
              <Button title="Отмена" variant="secondary" onPress={() => setRejectMode(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Отклонить" variant="danger" onPress={onReject} loading={rejecting.isLoading} />
            </View>
          </>
        ) : (
          <>
            <View style={{ flex: 1 }}>
              <Button title="Отклонить" variant="secondary" onPress={() => setRejectMode(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Подтвердить" onPress={onApprove} loading={approving.isLoading} />
            </View>
          </>
        )}
      </Row>
    </Card>
  );
}
