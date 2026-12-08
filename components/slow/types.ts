import type { BottleneckKind, FileScope } from "@/utils/slowRequests";

export type { FileScope };

export interface SlowQuery {
  file: FileScope;
  /** Threshold in ms (default 3000). */
  minMs: number;
  bottleneck: BottleneckKind | "all";
  expand: string;
}
