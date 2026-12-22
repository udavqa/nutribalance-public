/// <reference types="node" />
// Настоящие таблицы и миграции приложения в одноразовой SQLite без эмулятора.
export async function createSqliteMock() {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  type Args = import("node:sqlite").SQLInputValue[];
  return {
    openDatabaseAsync: async () => ({
      execAsync: async (sql: string) => db.exec(sql),
      runAsync: async (sql: string, ...args: Args) => db.prepare(sql).run(...args),
      getFirstAsync: async (sql: string, ...args: Args) => db.prepare(sql).get(...args),
      getAllAsync: async (sql: string, ...args: Args) => db.prepare(sql).all(...args),
      withTransactionAsync: async (work: () => Promise<void>) => {
        db.exec("BEGIN");
        try {
          await work();
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    }),
  };
}
