import { router } from "expo-router";
import { IconButton } from "./ui";

/** Вернуться на главный экран (вкладка «Дневник»), закрыв все открытые поверх него экраны. */
export function goToDiary() {
  router.dismissTo("/");
}

export function HomeButton() {
  return <IconButton icon="home" label="В дневник" onPress={goToDiary} />;
}
