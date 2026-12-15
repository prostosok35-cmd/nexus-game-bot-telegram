// Локальный адаптер: bun:sqlite под интерфейсом D1Database.
// Нужен только тестам API — в облаке настоящий D1. Асинхронный, как D1.
import { Database } from "bun:sqlite";

export class SqliteD1 {
  constructor(private db: Database) {}

  // Подготовка отложенная: bun:sqlite валидирует запрос сразу, а схема
  // создаётся пакетом в том же батче (CREATE INDEX после CREATE TABLE).
  prepare(query: string) {
    return {
      text: query,
      bind: (...params: unknown[]) => ({
        // D1 возвращает { results }, run — { success }.
        all: async <T>() => ({ results: this.db.prepare(query).all(...(params as never[])) as T[] }),
        first: async <T>() => ((this.db.prepare(query).get(...(params as never[])) as T) ?? null),
        run: async () => {
          const info = this.db.prepare(query).run(...(params as never[]));
          return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        },
      }),
    };
  }

  async batch<T = unknown>(stmts: { text?: string }[]): Promise<T[]> {
    // Для схемы достаточно выполнить по очереди; D1-атомарность здесь не нужна.
    for (const s of stmts) {
      if (s.text) this.db.run(s.text);
    }
    return [] as T[];
  }
}
