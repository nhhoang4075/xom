import { expect, mock, test } from "bun:test";
import type Phaser from "phaser";
import { AreaFireworks } from "#src/scene/area-fireworks.ts";

function scene() {
  const graphics = {
    clear: mock().mockReturnThis(),
    setDepth: mock().mockReturnThis(),
    setScrollFactor: mock().mockReturnThis(),
    setPosition: mock().mockReturnThis(),
    setScale: mock().mockReturnThis(),
    fillStyle: mock().mockReturnThis(),
    fillRect: mock().mockReturnThis(),
    destroy: mock(),
  };
  const camera = { width: 375, height: 667, zoom: 2 };
  const add = { graphics: mock(() => graphics) };
  const world = { cameras: { main: camera }, add } as unknown as Phaser.Scene;
  return { world, graphics, add, camera };
}

test("fireworks start on the first frame, stay visible across zoom changes and release their layer", () => {
  const { world, graphics, add, camera } = scene();
  const fireworks = new AreaFireworks(world, () => false);
  fireworks.update(null, 5);
  expect(add.graphics).not.toHaveBeenCalled();
  fireworks.update(10, 10);
  expect(graphics.fillRect).toHaveBeenCalled();
  expect(graphics.setScrollFactor).toHaveBeenCalledWith(0);
  expect(graphics.setScale).toHaveBeenCalledWith(0.5);
  camera.zoom = 1;
  fireworks.update(10, 500);
  expect(graphics.setScale).toHaveBeenCalledWith(1);
  expect(add.graphics).toHaveBeenCalledTimes(1);
  expect(graphics.destroy).not.toHaveBeenCalled();
  fireworks.update(10, 2010);
  fireworks.update(10, 3010);
  expect(graphics.destroy).toHaveBeenCalledTimes(1);
});

test("reduced motion suppresses the effect and immediately removes an active layer", () => {
  const { world, graphics, add } = scene();
  let reduced = true;
  const fireworks = new AreaFireworks(world, () => reduced);
  fireworks.update(0, 10);
  expect(add.graphics).not.toHaveBeenCalled();
  reduced = false;
  fireworks.update(100, 110);
  expect(graphics.fillRect).toHaveBeenCalled();
  reduced = true;
  fireworks.update(100, 120);
  expect(graphics.destroy).toHaveBeenCalledTimes(1);
});
