export const MAX_AI_NOTES = 2000;

export interface ValueHintsSetting {
  valueHints?: boolean;
  environment?: string;
}

export const effectiveValueHints = ({
  valueHints,
  environment,
}: ValueHintsSetting): boolean => valueHints ?? environment !== "prod";
