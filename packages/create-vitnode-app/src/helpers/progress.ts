import { spinner as createSpinner } from "@clack/prompts";

/** What the setup tells the reader while it works. */
export interface Progress {
  /** Runs `print` where a spinner cannot draw over it. */
  interrupt: (print: () => void) => void;
  /** Takes the spinner away, before an error is printed. */
  pause: () => void;
  /** A step long enough to name: a line of its own in a log. */
  phase: (message: string) => void;
  /** A quick step. Only the spinner shows it. */
  step: (message: string) => void;
  stop: (message: string) => void;
}

const spinnerProgress = (): Progress => {
  const spinner = createSpinner();
  let current = "";
  let running = false;
  const show = (message: string) => {
    current = message;
    if (running) spinner.message(message);
    else spinner.start(message);
    running = true;
  };

  return {
    interrupt: print => {
      if (!running) {
        print();

        return;
      }
      // A clack spinner owns its terminal line: what is printed while it spins
      // lands on that line.
      spinner.clear();
      print();
      spinner.start(current);
    },
    pause: () => {
      if (running) spinner.clear();
      running = false;
    },
    phase: show,
    step: show,
    stop: message => {
      spinner.stop(message);
      running = false;
    },
  };
};

/** For a pipe, a log or a coding agent: one line per phase, nothing that moves. */
export const plainProgress = (
  write: (line: string) => void = line => {
    console.log(line);
  },
): Progress => ({
  interrupt: print => {
    print();
  },
  pause: () => undefined,
  phase: write,
  step: () => undefined,
  stop: write,
});

export const createProgress = (isTTY: boolean): Progress =>
  isTTY ? spinnerProgress() : plainProgress();
