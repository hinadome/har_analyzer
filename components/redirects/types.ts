export type FileScope = "all" | number;

export interface RedirectsQuery {
  file: FileScope;
  /** Show only broken chains when true. */
  brokenOnly: boolean;
  expand: string;
}
