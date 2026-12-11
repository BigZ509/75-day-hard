import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

// The standard shadcn/ui class-name helper that the copied Trophy components import as `cn`.
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
