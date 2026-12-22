import { computeDiff, type WhitespaceMode } from "./diff";

export type DiffRequest = {
  id: number;
  leftText: string;
  rightText: string;
  whitespace: WhitespaceMode;
  ignoreCase: boolean;
};

self.onmessage = (event: MessageEvent<DiffRequest>) => {
  const { id, leftText, rightText, whitespace, ignoreCase } = event.data;
  self.postMessage({
    id,
    result: computeDiff(leftText, rightText, whitespace, ignoreCase),
  });
};
