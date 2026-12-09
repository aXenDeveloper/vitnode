export const CtrlOrCommandCharacter = () => {
  const isApple =
    typeof window === "undefined" ||
    /Mac|iPhone|iPad|iPod/.test(window.navigator.userAgent);
  const key = isApple ? "⌘" : "Ctrl";

  return key;
};
