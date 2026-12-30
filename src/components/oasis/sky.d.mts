export type Choice = "auto" | "dawn" | "day" | "dusk" | "night";
export const labels: Record<Choice, string>;
export const preferenceKey: string;
export function sceneFor(choice: Choice, localTime?: Date): Exclude<Choice, "auto">;
export function readChoice(): Choice;
export function writeChoice(choice: Choice): boolean;