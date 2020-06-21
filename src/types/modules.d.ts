declare module 'sql.js' {
  export interface SqlStatement {
    bind(params?: any[] | Record<string, any>): boolean;
    step(): boolean;
    getAsObject(params?: any[] | Record<string, any>): Record<string, any>;
    free(): boolean;
  }

  export interface SqlExecResult {
    columns: string[];
    values: any[][];
  }

  export interface SqlDatabase {
    run(sql: string, params?: any[] | Record<string, any>): SqlDatabase;
    exec(sql: string): SqlExecResult[];
    prepare(sql: string): SqlStatement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlDatabase;
  }

  export default function initSqlJs(config?: {
    wasmBinary?: Uint8Array | Buffer;
    locateFile?: (file: string) => string;
  }): Promise<SqlStatic>;
}

declare module 'marked' {
  interface MarkedOptions {
    gfm?: boolean;
    breaks?: boolean;
    headerIds?: boolean;
  }

  function marked(src: string, options?: MarkedOptions): string;
  namespace marked {
    function setOptions(options: MarkedOptions): void;
  }
  export = marked;
}

declare module 'dompurify' {
  interface DOMPurifyStatic {
    isSupported: boolean;
    sanitize(dirty: string, config?: Record<string, any>): string;
  }
  const createDOMPurify: DOMPurifyStatic & ((window?: any) => DOMPurifyStatic);
  export = createDOMPurify;
}
