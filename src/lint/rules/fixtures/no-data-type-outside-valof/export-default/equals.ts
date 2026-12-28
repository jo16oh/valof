interface Assigned {
  id: string;
}
// @ts-expect-error this form is for a CommonJS module
export = Assigned;
