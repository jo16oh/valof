import { Val } from "valof";

type Members = { [name: string]: () => number };
declare const others: Members[];
declare const other: Members;

type Shape = Val<"Shape", { r: number }>;
export const Shape = Val.companion<Shape>()
  .implAssoc(() => ({
    parameter: () => 1,
    renamed: () => 1,
    remaining: () => 1,
    element: () => 1,
    defaulted: () => 1,
    at: () => 1,
    constant: () => 1,
    hoisted: () => 1,
    declared: () => 1,
    classed: () => 1,
    looped: () => 1,
    caught: () => 1,
    switched: () => 1,
    ofRest: () => 1,
    outside: () => 1,
    discriminant: () => 1,
    initial: () => 1,
    value: () => 1,
    besideArrow: () => 1,
    besideExpression: () => 1,
    besideDeclaration: () => 1,
  }))
  // Each of these reads another binding of the same name.
  .implAssoc((supplied) => ({
    viaParameter: (supplied: Members) => supplied.parameter,
    viaRenamed: ({ to: supplied }: { to: Members }) => supplied.renamed,
    viaRemaining: ({ r, ...supplied }: Members) => [r, supplied.remaining],
    viaElement: ([supplied]: [Members]) => supplied.element,
    viaDefaulted: () => [(supplied = other) => supplied["defaulted"]],
    viaAt: () => [(...supplied: number[]) => supplied.at(0)],
    viaMethod(supplied: Members) {
      const { parameter } = supplied;
      return parameter;
    },
    viaConstant: () => {
      const supplied = other;
      return () => supplied.constant;
    },
    viaHoisted: (on: boolean) => {
      if (on) {
        var supplied: Members | undefined = other;
      }
      return supplied?.["hoisted"];
    },
    viaDeclared: () => {
      function supplied() {}
      supplied.declared = 1;
      return supplied;
    },
    viaClassed: () => {
      class supplied {
        static classed = 1;
      }
      return supplied.classed;
    },
    viaLooped: () => {
      for (const supplied of others) supplied["looped"]?.();
    },
    viaCaught: () => {
      try {
        return other;
      } catch (supplied: any) {
        return supplied.caught;
      }
    },
    viaSwitched: (on: number) => {
      switch (on) {
        case 1:
          const supplied: any = other;
          return supplied;
        default:
          return supplied.switched;
      }
    },
  }))
  .implAssoc(({ seal, ...rest }) => ({ viaRest: (rest: Members) => [seal, rest.ofRest] }))
  // The parameter is still read outside the scope that shadows it.
  .implAssoc((supplied) => ({
    viaOutside: () => {
      {
        const supplied = other;
        void supplied;
      }
      return supplied.outside();
    },
    viaDiscriminant: () => {
      switch (supplied.discriminant()) {
        case 1:
          const supplied = other;
          return supplied;
        default:
          return other;
      }
    },
    viaInitial: () => [
      (one = supplied.initial()) => {
        var supplied = other;
        return [one, supplied];
      },
    ],
    viaValue: () => [(one = supplied) => [one, supplied.value()]],
    viaBesideArrow: () => {
      [1].map(() => {
        var supplied = other;
        return supplied;
      });
      return supplied.besideArrow();
    },
    viaBesideExpression: () => {
      [1].map(function () {
        var supplied = other;
        return supplied;
      });
      return supplied.besideExpression();
    },
    viaBesideDeclaration: () => {
      function inner() {
        var supplied = other;
        return supplied;
      }
      return [inner, supplied.besideDeclaration()];
    },
  }))
  .build();
