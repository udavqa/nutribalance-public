// Сканер (ФТ.03, ТЗ п. 4.6): EAN-13/8, UPC-A/E и DataMatrix «Честный ЗНАК».
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { normalizeBarcode, type MealType, type ScannedCodeType } from "@nutribalance/shared";
import { useLookupBarcodeMutation, type QueryError } from "@/api/endpoints";
import type { BarcodeNotFoundDetails } from "@/api/types";
import { Button, Empty, Screen, Txt } from "@/components/ui";
import { trackScan } from "@/lib/timings";
import { hasNutrients } from "@/lib/product";
import * as repo from "@/local/repo";
import { useAppSelector } from "@/store";
import { radius, spacing, usePalette } from "@/theme";

const TYPES = ["ean13", "ean8", "upc_a", "upc_e", "datamatrix"] as const;

function scannedType(type: string): ScannedCodeType {
  const t = type.toLowerCase();
  return (TYPES as readonly string[]).includes(t) ? (t as ScannedCodeType) : "unknown";
}

export default function ScanScreen() {
  const p = usePalette();
  const { meal, date } = useLocalSearchParams<{ meal: MealType; date: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [lookup] = useLookupBarcodeMutation();
  const online = useAppSelector((s) => s.sync.online);
  const busy = useRef(false);
  const [status, setStatus] = useState("Наведите камеру на штрих-код");

  const unlock = (delay = 1500) => setTimeout(() => (busy.current = false), delay);

  function goPortion(productId: string) {
    router.replace({ pathname: "/add/portion", params: { productId, meal, date } });
  }

  function offerCreate(message: string, prefill: { barcode: string; name?: string | null; brand?: string | null }) {
    Alert.alert(message, "Хотите добавить его вручную?", [
      { text: "Нет", style: "cancel", onPress: () => unlock(500) },
      {
        text: online ? "Создать продукт" : "Внести КБЖУ вручную",
        onPress: () => {
          if (!online) {
            router.replace({ pathname: "/add/quick", params: { meal, date, name: prefill.name ?? `Штрих-код ${prefill.barcode}` } });
            return;
          }
          router.replace({ pathname: "/product/new", params: { meal, date, barcode: prefill.barcode, name: prefill.name ?? "", brand: prefill.brand ?? "" } });
        },
      },
    ]);
  }

  async function onScanned(result: BarcodeScanningResult) {
    if (busy.current) return;
    busy.current = true;
    const started = performance.now();

    const normalized = normalizeBarcode(result.data, scannedType(result.type));
    if (normalized.status === "invalid") {
      setStatus("Код не распознан, попробуйте еще раз");
      unlock();
      return;
    }
    if (normalized.status === "in_store") {
      Alert.alert("Весовой товар магазина", "Такие коды есть только в кассе магазина — найдите продукт через поиск.", [
        { text: "К поиску", onPress: () => router.back() },
      ]);
      return;
    }

    const code = normalized.code;
    setStatus(`Ищем ${code}…`);
    const cached = await repo.cachedByBarcode(code);
    if (cached && hasNutrients(cached)) {
      trackScan(cached.id, started, "cache");
      goPortion(cached.id);
      return;
    }
    if (!online) {
      offerCreate("Нет сети, и продукта нет среди сохраненных", { barcode: code });
      return;
    }

    let res;
    try {
      res = await lookup({ code, type: "unknown" });
    } catch {
      offerCreate("Не удалось связаться с базой продуктов", { barcode: code });
      return;
    }
    if ("data" in res && res.data) {
      await repo.cacheProducts([res.data.product]);
      trackScan(res.data.product.id, started, res.data.from);
      goPortion(res.data.product.id);
      return;
    }
    const error = res.error as QueryError;
    if (error.code === "product_not_found") {
      const details = error.details as BarcodeNotFoundDetails | undefined;
      offerCreate(error.message, details?.prefill ?? { barcode: code });
    } else if (error.code === "in_store_barcode") {
      Alert.alert(error.message, undefined, [{ text: "К поиску", onPress: () => router.back() }]);
    } else if (error.code === "network" || error.status === 0) {
      offerCreate("Не удалось связаться с базой продуктов", { barcode: code });
    } else {
      setStatus(error.message);
      unlock(2500);
    }
  }

  if (!permission) return <Screen>{null}</Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Empty
          icon="camera-outline"
          title="Нужен доступ к камере"
          text="Камера используется только для сканирования штрих-кодов продуктов">
          {permission.canAskAgain ? (
            <Button title="Разрешить" onPress={requestPermission} />
          ) : (
            <Txt secondary center variant="small">
              Разрешите доступ к камере в настройках телефона
            </Txt>
          )}
        </Empty>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: [...TYPES] }}
        onBarcodeScanned={onScanned}
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={[styles.frame, { borderColor: p.accent }]} />
      </View>
      <View style={[styles.hint, { backgroundColor: p.surface }]}>
        <Txt center>{status}</Txt>
        <Txt center variant="small" secondary>
          Подходят штрих-коды и коды маркировки «Честный ЗНАК»
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  frame: { width: 260, height: 180, borderWidth: 3, borderRadius: radius.lg },
  hint: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.xxl,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
});
