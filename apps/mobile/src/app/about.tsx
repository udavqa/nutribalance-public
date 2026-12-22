// О приложении: источники данных (атрибуция ODbL) и дисклеймер.
import Constants from "expo-constants";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { timingReport } from "@/lib/timings";
import { Card, ListItem, Screen, Txt } from "@/components/ui";

export default function AboutScreen() {
  return (
    <Screen scroll>
      <Card>
        <Txt variant="title">NutriBalance</Txt>
        <Txt secondary>Версия {Constants.expoConfig?.version ?? "—"}</Txt>
        <Txt>Дневник питания: калории, белки, жиры, углеводы, вода, активность и вес.</Txt>
      </Card>
      <ListItem
        icon="shield-checkmark-outline"
        title="Политика конфиденциальности"
        chevron
        onPress={() => router.push("/privacy")}
      />
      <Card>
        <Txt bold>Скорость работы</Txt>
        <Txt variant="small" secondary>
          До 10 последних успешных замеров в миллисекундах за этот сеанс. Новые значения справа.
        </Txt>
        {timingReport().map(({ key, label, values }) => (
          <Txt key={key}>{label} — {values.length ? values.join(", ") + " мс" : "нет замеров"}</Txt>
        ))}
        <Txt variant="small" secondary>
          Дневник — от начала восстановления сессии, поиск — от последнего символа, код — от распознавания.
          Отсчёт заканчивается при разметке экрана или первой строки результата. Замеры хранятся только в памяти.
        </Txt>
      </Card>
      <Txt bold>Источники данных</Txt>
      <ListItem
        icon="globe-outline"
        title="Open Food Facts"
        subtitle="Данные о продуктах по штрих-коду распространяются по лицензии ODbL"
        chevron
        onPress={() => void WebBrowser.openBrowserAsync("https://world.openfoodfacts.org")}
      />
      <ListItem
        icon="document-text-outline"
        title="Лицензия ODbL"
        chevron
        onPress={() => void WebBrowser.openBrowserAsync("https://opendatacommons.org/licenses/odbl/1-0/")}
      />
      <Card>
        <Txt bold>Важно</Txt>
        <Txt variant="small" secondary>
          Нормы рассчитываются по формуле Миффлина — Сан Жеора и носят информационный характер. Приложение не заменяет
          консультацию врача или диетолога.
        </Txt>
      </Card>
    </Screen>
  );
}
