import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
const base = "h-10 w-full rounded-md border bg-card px-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-ring";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(base, className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(base, className)} {...p} />;
