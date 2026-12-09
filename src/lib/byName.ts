/** People in A to Z order, ignoring upper and lower case ("adam" before "Alejandro") */
export const compareNames = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
export const byName = (a: { name: string }, b: { name: string }) => compareNames(a.name, b.name);
