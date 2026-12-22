import type { TownPanInput } from "./camera";

/** 键位映射：WASD 与方向键都落到同一个四向状态；用 event.code 避开输入法与大小写。 */
const KEY_BINDINGS: Record<string, keyof TownPanInput> = {
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
};

/** 键盘平移输入的句柄：读 `input` 得到当前按下的方向，卸载页面时调 `dispose`。 */
export interface KeyboardPanInput {
  input: TownPanInput;
  dispose(): void;
}

/**
 * 把 WASD 与方向键接到一个可变的四向状态上。窗口失焦、指针离开窗口或切到别的标签页时
 * 清空按键状态，避免回来时相机还朝着旧方向滑动。
 */
export function attachKeyboardPanInput(): KeyboardPanInput {
  const input: TownPanInput = { left: false, right: false, up: false, down: false };

  const onKeyDown = (event: KeyboardEvent): void => {
    const direction = KEY_BINDINGS[event.code];
    if (!direction) return;
    input[direction] = true;
    // 方向键默认会滚动页面，按住方向键逛地图时不该带动页面。
    event.preventDefault();
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    const direction = KEY_BINDINGS[event.code];
    if (!direction) return;
    input[direction] = false;
  };

  const clear = (): void => {
    input.left = false;
    input.right = false;
    input.up = false;
    input.down = false;
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) clear();
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clear);
  document.addEventListener("mouseleave", clear);
  document.addEventListener("visibilitychange", onVisibilityChange);

  return {
    input,
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clear);
      document.removeEventListener("mouseleave", clear);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
}
