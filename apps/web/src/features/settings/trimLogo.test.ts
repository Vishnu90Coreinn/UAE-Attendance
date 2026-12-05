import { expect, it } from "vitest";
import { contentBox } from "./trimLogo";

function picture(width: number, height: number, background: number[], dots: [number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(background, i * 4);
  for (const [x, y] of dots) data.set([20, 80, 80, 255], (y * width + x) * 4);
  return data;
}

it("finds the drawing inside a white or see-through border", () => {
  for (const background of [[250, 250, 250, 255], [0, 0, 0, 0]]) {
    expect(contentBox(picture(10, 8, background, [[2, 3], [6, 5]]), 10, 8)).toEqual({ x: 2, y: 3, width: 5, height: 3 });
  }
});

it("has nothing to cut from a blank picture", () => {
  expect(contentBox(picture(4, 4, [255, 255, 255, 255], []), 4, 4)).toBeNull();
});
