// Tipos mínimos do AsyncLocalStorage (flag "nodejs_als" do Workers), sem trazer todos os tipos do Node.
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    getStore(): T | undefined;
    run<R>(store: T, fn: () => R): R;
  }
}
