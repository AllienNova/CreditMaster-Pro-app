/**
 * An in-memory stand-in for investment_holdings and investment_portfolios that
 * refuses what Postgres refuses: unknown columns, and a holding with no
 * portfolio. Routes that name a column the table lacks fail here too.
 */

type Row = Record<string, unknown>;

const COLUMNS: Record<string, string[]> = {
  investment_holdings: [
    "id", "portfolio_id", "user_id", "symbol", "name", "asset_type", "quantity",
    "average_cost", "current_price", "current_value", "gain_loss",
    "gain_loss_percent", "sector", "created_at", "updated_at",
  ],
  investment_portfolios: ["id", "user_id", "name", "created_at"],
};

const REQUIRED: Record<string, string[]> = {
  investment_holdings: [
    "portfolio_id", "symbol", "name", "asset_type", "quantity", "average_cost",
  ],
  investment_portfolios: ["user_id", "name"],
};

interface Result {
  data: unknown;
  error: Error | null;
}

class Query implements PromiseLike<Result> {
  private filters: Array<[string, unknown]> = [];
  private change: { kind: "insert" | "update" | "delete"; values: Row } | null =
    null;
  private single_ = false;
  private max = Infinity;

  constructor(
    private readonly tables: HoldingsTables,
    private readonly table: string,
  ) {}

  select() {
    return this;
  }
  order() {
    return this;
  }
  limit(count: number) {
    this.max = count;
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }
  insert(values: Row) {
    this.change = { kind: "insert", values };
    return this;
  }
  update(values: Row) {
    this.change = { kind: "update", values };
    return this;
  }
  delete() {
    this.change = { kind: "delete", values: {} };
    return this;
  }
  single() {
    this.single_ = true;
    return this;
  }
  maybeSingle() {
    this.single_ = true;
    return this;
  }

  then<A = Result, B = never>(
    onResolve?: ((value: Result) => A | PromiseLike<A>) | null,
    onReject?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    return Promise.resolve(this.run()).then(onResolve, onReject);
  }

  private run(): Result {
    const named = [
      ...this.filters.map(([column]) => column),
      ...Object.keys(this.change?.values ?? {}),
    ];
    const unknown = named.find((c) => !COLUMNS[this.table].includes(c));
    if (this.tables.failure ?? unknown) {
      const message = this.tables.failure ?? `column "${unknown}" does not exist`;
      return { data: null, error: new Error(message) };
    }
    const { error, rows } = this.apply();
    if (error) return { data: null, error };
    const data = rows.slice(0, this.max);
    return { data: this.single_ ? (data[0] ?? null) : data, error: null };
  }

  private apply(): { error?: Error; rows: Row[] } {
    const all = this.tables.rows[this.table];
    if (this.change?.kind === "insert") {
      const { values } = this.change;
      const missing = REQUIRED[this.table].find((c) => values[c] == null);
      if (missing) {
        return { error: new Error(`null value in column "${missing}"`), rows: [] };
      }
      const row = {
        id: `${this.table}-${all.length + 1}`,
        current_price: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
        ...values,
      };
      all.push(row);
      return { rows: [row] };
    }
    const matched = all.filter((row) =>
      this.filters.every(([column, value]) => row[column] === value),
    );
    if (this.change?.kind === "update") {
      matched.forEach((row) => Object.assign(row, this.change?.values));
    }
    if (this.change?.kind === "delete") {
      this.tables.rows[this.table] = all.filter((r) => !matched.includes(r));
    }
    return { rows: matched };
  }
}

export class HoldingsTables {
  failure: string | null = null;
  rows: Record<string, Row[]> = {
    investment_holdings: [],
    investment_portfolios: [],
  };

  from = (table: string) => new Query(this, table);

  reset() {
    this.failure = null;
    this.rows = { investment_holdings: [], investment_portfolios: [] };
  }

  get holdings() {
    return this.rows.investment_holdings;
  }
  get portfolios() {
    return this.rows.investment_portfolios;
  }
}
