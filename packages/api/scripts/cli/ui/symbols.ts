export interface Symbols {
  brand: string;
  bullet: string;
  corner: string;
  dot: string;
  error: string;
  large: string;
  line: string;
  pending: string;
  spinner: readonly string[];
  success: string;
  tee: string;
  warning: string;
}

const UNICODE: Symbols = {
  brand: "◆",
  bullet: "•",
  corner: "└",
  dot: "●",
  error: "✖",
  large: "▲",
  line: "─",
  pending: "○",
  spinner: ["◒", "◐", "◓", "◑"],
  success: "✓",
  tee: "├",
  warning: "!",
};

const ASCII: Symbols = {
  brand: "*",
  bullet: "-",
  corner: "`-",
  dot: "*",
  error: "x",
  large: "^",
  line: "-",
  pending: "o",
  spinner: ["-", "\\", "|", "/"],
  success: "+",
  tee: "+",
  warning: "!",
};

export const createSymbols = (unicode: boolean): Symbols =>
  unicode ? UNICODE : ASCII;
