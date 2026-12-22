export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  /** Сетевая ошибка: сервер недоступен (нет интернета). */
  get isNetwork(): boolean {
    return this.status === 0;
  }
}
