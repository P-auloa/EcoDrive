export interface Env {
  DB: D1Database;
  GEMINI_API_KEY?: string;
  ADMIN_TOKEN?: string;
}

export interface D1Result<T = unknown> {
  results: T[];
  meta: {
    changes: number;
    last_row_id?: number;
  };
}

export interface D1PreparedStatement {
  bind(...values: Array<string | number | null>): D1PreparedStatement;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export type PagesFunction<
  Environment = Env,
  Parameters extends Record<string, string | string[]> = Record<string, string | string[]>,
> =
  (context: {
    request: Request;
    env: Environment;
    params: Parameters;
  }) => Response | Promise<Response>;

export interface FuelRecord {
  id: number;
  date: string;
  odometer: number;
  gasoline_liters: number;
  ethanol_liters: number;
  price_gasoline: number;
  price_ethanol: number;
  total_cost: number;
}
