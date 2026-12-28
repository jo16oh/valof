type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

export type ReadonlyKey<T, K extends keyof T> = Equal<Pick<T, K>, Readonly<Pick<T, K>>>;

export type Homomorphic<P> = { [K in keyof P]: P[K] };

export type Same<A, B> =
  (<Y>() => Y extends A ? 1 : 2) extends <Y>() => Y extends B ? 1 : 2 ? true : false;
