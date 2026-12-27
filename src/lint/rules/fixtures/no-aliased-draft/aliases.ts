import { Val } from "valof";

type Order = Val<"Order", { id: string; total: number; note: { text: string } }>;
const Order = Val.companion<Order>().build();

declare const order: Order;
declare function audit(o: object): void;

Order.patch(order, (d) => {
  const kept = d;
  kept.total = 1;
});
Order.patch(order, (d) => {
  Object.assign(d, { id: "x" });
});
Order.patch(order, (d) => {
  [1].forEach(() => audit(d));
});
Order.patch(order, function (d) {
  const both = [d, { d }];
  Reflect.set(both, "0", 1);
});
Order.patch((d) => {
  audit(d);
})(order);
Order.patch(order, (d) => {
  function log(n: number) {
    audit({ n, d });
  }
  log(1);
});
Order.patch(order, (d) => {
  function log({ d: n } = { d: 1 }, o: object = d) {
    audit({ n, o, d });
  }
  log();
});
Order.patch(order, (d) => {
  {
    function d() {}
    d();
  }
  audit(d);
});
