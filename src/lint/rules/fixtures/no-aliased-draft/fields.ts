import { Val } from "valof";

type Order = Val<"Order", { id: string; total: number; note: { text: string } }>;
const Order = Val.companion<Order>().build();

declare const order: Order;
declare function eligible(total: number): boolean;

Order.patch(order, (d) => {
  d.total = d.total + 1;
  d["id"] = "x";
  const note = d.note;
  note.text = "t";
  if (eligible(d.total)) d.id = "y";
  const copy = { ...d };
  copy.id = "z";
  [1].forEach((d) => audit(d));
  function inner(d: number) {
    audit(d);
  }
  inner(1);
  function log(d: number) {
    audit(d);
  }
  log(d.total);
  const shape = { d: 1 };
  shape.d = 2;
});
Order.patch(order, (d) => {
  function byDefault(d = 1) {
    audit(d);
  }
  function byRest(...d: number[]) {
    audit(d.length, d);
  }
  function byKey({ d }: { d: number }) {
    audit(d);
  }
  function byRenamedKey({ n: d = 1 }: { n?: number }) {
    audit(d);
  }
  function byObjectRest({ n, ...d }: { n: number; m: number }) {
    audit(n, d);
  }
  function byNestedElement([, [d]]: [number, [number]]) {
    audit(d);
  }
  byDefault(d.total);
  byRest(d.total);
  byKey({ d: d.total });
  byRenamedKey({ n: d.total });
  byObjectRest({ n: d.total, m: 1 });
  byNestedElement([1, [d.total]]);
  [1].forEach((d = 1) => audit(d));
});
Order.patch(order, (d) => {
  d.total = 1;
  {
    audit(d);
    function d() {}
  }
  [1].forEach(function d() {
    audit(d);
  });
});

declare function audit(...values: unknown[]): void;
