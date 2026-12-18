const jacket: Record<string, number[]> = {
  XS:[43,40,25.5,19,24.5,8.5], S:[45,42,26,19.5,25,9],
  M:[47,44,26.5,20,25.5,9.5], L:[50,46,27,20.5,26,10],
  XL:[52,48,27.5,21,26.5,10.5], "2XL":[54,52,28,21.5,27,11],
  "3XL":[56,54,28.5,22,27.5,11.5], "4XL":[60,57,29,22.5,28,12],
  "5XL":[64,61,29.5,23,28.5,12], "6XL":[68,65,30,23.5,29,13],
};
export function measurements(size:string) {
  const key = size?.toUpperCase().replace(/^X{2,6}L$/, s => String(s.length-1)+"XL");
  return jacket[key];
}
