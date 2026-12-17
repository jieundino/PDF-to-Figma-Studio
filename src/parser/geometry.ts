export type Matrix = [number, number, number, number, number, number];
export type Point = [number, number];
export type Bounds = [number, number, number, number];
export const identity: Matrix = [1, 0, 0, 1, 0, 0];
export const compose = ([a,b,c,d,e,f]: Matrix, [g,h,i,j,k,l]: Matrix): Matrix =>
  [a*g+c*h, b*g+d*h, a*i+c*j, b*i+d*j, a*k+c*l+e, b*k+d*l+f];
export const point = ([a,b,c,d,e,f]: Matrix, x: number, y: number): Point => [a*x+c*y+e, b*x+d*y+f];
export function transformBounds(m: Matrix, [x,y,r,b]: Bounds): Bounds {
  const corners = [point(m,x,y),point(m,r,y),point(m,x,b),point(m,r,b)];
  return [Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),
    Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
}
export function intersect(a: Bounds, b: Bounds): Bounds {
  return [Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
}
export function contains(a: Bounds, b: Bounds, tolerance=0.02) {
  return a[0]<=b[0]+tolerance && a[1]<=b[1]+tolerance && a[2]>=b[2]-tolerance && a[3]>=b[3]-tolerance;
}
export const snap = (value: number) => Math.round(value*10000)/10000;
export const numbers = (...values: number[]) => values.map(snap).join(' ');
